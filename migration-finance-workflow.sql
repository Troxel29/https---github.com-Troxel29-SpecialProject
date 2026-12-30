-- Safe to rerun on an existing database. Existing users and finance data are retained.
-- Adds department budgets, purchase requests, and DGC alternate-approver support.

set @delegation_column_sql = if(
    exists (
        select 1 from information_schema.columns
        where table_schema = database()
          and table_name = 'organizations'
          and column_name = 'dgc_delegation_active'
    ),
    'select 1',
    'alter table organizations add column dgc_delegation_active tinyint(1) not null default 0 after created_by'
);
prepare add_delegation_column from @delegation_column_sql;
execute add_delegation_column;
deallocate prepare add_delegation_column;

set @delegate_column_sql = if(
    exists (
        select 1 from information_schema.columns
        where table_schema = database()
          and table_name = 'organization_members'
          and column_name = 'is_dgc_delegate'
    ),
    'select 1',
    'alter table organization_members add column is_dgc_delegate tinyint(1) not null default 0 after role'
);
prepare add_delegate_column from @delegate_column_sql;
execute add_delegate_column;
deallocate prepare add_delegate_column;

alter table organization_members modify role varchar(32) not null default 'member';

set @drop_role_constraint_sql = if(
    exists (
        select 1 from information_schema.table_constraints
        where constraint_schema = database()
          and table_name = 'organization_members'
          and constraint_name = 'chk_organization_members_role'
          and constraint_type = 'CHECK'
    ),
    'alter table organization_members drop constraint chk_organization_members_role',
    'select 1'
);
prepare drop_role_constraint from @drop_role_constraint_sql;
execute drop_role_constraint;
deallocate prepare drop_role_constraint;

alter table organization_members
    add constraint chk_organization_members_role
    check (role in ('admin', 'accounts', 'hr', 'analytic_advisory', 'dgc', 'member'));

create table if not exists department_allocations (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    department varchar(24) not null,
    period_start date not null,
    period_end date not null,
    allocated_amount decimal(14, 2) not null,
    created_by char(36) character set ascii collate ascii_bin not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    unique key uq_department_allocation_period (organization_id, department, period_start, period_end),
    unique key uq_department_allocation_id_organization (id, organization_id),
    constraint chk_department_allocations_department
        check (department in ('hr', 'analytic_advisory')),
    constraint chk_department_allocations_amount
        check (allocated_amount >= 0),
    constraint chk_department_allocations_period
        check (period_end >= period_start),
    constraint fk_department_allocations_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_department_allocations_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB;

create table if not exists purchase_requests (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    allocation_id char(36) character set ascii collate ascii_bin null,
    requested_by char(36) character set ascii collate ascii_bin not null,
    requester_role varchar(32) not null,
    allocation_department varchar(24) not null,
    requested_for date not null,
    item_name varchar(255) not null,
    purpose varchar(1000) not null,
    amount decimal(14, 2) not null,
    coa_code varchar(32) not null,
    coa_name varchar(255) not null,
    is_early_request tinyint(1) not null default 0,
    code_confirmed tinyint(1) not null default 0,
    status varchar(32) not null,
    paid_at timestamp null default null,
    payment_reference varchar(255) null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    key idx_purchase_requests_org_status_date (organization_id, status, requested_for),
    key idx_purchase_requests_created_by (requested_by),
    constraint chk_purchase_requests_department
        check (allocation_department in ('hr', 'analytic_advisory')),
    constraint chk_purchase_requests_amount
        check (amount > 0),
    constraint chk_purchase_requests_status
        check (status in ('hr_review', 'early_accounts_review', 'accounts_review', 'dgc_approval', 'approved', 'paid', 'rejected', 'needs_funding')),
    constraint fk_purchase_requests_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_purchase_requests_allocation
        foreign key (allocation_id, organization_id)
        references department_allocations(id, organization_id) on delete restrict,
    constraint fk_purchase_requests_requested_by
        foreign key (requested_by) references app_users(id) on delete restrict
) engine = InnoDB;

set @paid_at_column_sql = if(
    exists (
        select 1 from information_schema.columns
        where table_schema = database()
          and table_name = 'purchase_requests'
          and column_name = 'paid_at'
    ),
    'select 1',
    'alter table purchase_requests add column paid_at timestamp null default null after status'
);
prepare add_paid_at_column from @paid_at_column_sql;
execute add_paid_at_column;
deallocate prepare add_paid_at_column;

set @payment_reference_column_sql = if(
    exists (
        select 1 from information_schema.columns
        where table_schema = database()
          and table_name = 'purchase_requests'
          and column_name = 'payment_reference'
    ),
    'select 1',
    'alter table purchase_requests add column payment_reference varchar(255) null after paid_at'
);
prepare add_payment_reference_column from @payment_reference_column_sql;
execute add_payment_reference_column;
deallocate prepare add_payment_reference_column;

set @code_confirmed_column_sql = if(
    exists (
        select 1 from information_schema.columns
        where table_schema = database()
          and table_name = 'purchase_requests'
          and column_name = 'code_confirmed'
    ),
    'select 1',
    'alter table purchase_requests add column code_confirmed tinyint(1) not null default 0'
);
prepare add_code_confirmed_column from @code_confirmed_column_sql;
execute add_code_confirmed_column;
deallocate prepare add_code_confirmed_column;

set @drop_request_status_constraint_sql = if(
    exists (
        select 1 from information_schema.table_constraints
        where constraint_schema = database()
          and table_name = 'purchase_requests'
          and constraint_name = 'chk_purchase_requests_status'
          and constraint_type = 'CHECK'
    ),
    'alter table purchase_requests drop constraint chk_purchase_requests_status',
    'select 1'
);
prepare drop_request_status_constraint from @drop_request_status_constraint_sql;
execute drop_request_status_constraint;
deallocate prepare drop_request_status_constraint;

alter table purchase_requests
    add constraint chk_purchase_requests_status
    check (status in ('hr_review', 'early_accounts_review', 'accounts_review', 'dgc_approval', 'approved', 'paid', 'rejected', 'needs_funding'));

create table if not exists purchase_request_events (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    request_id char(36) character set ascii collate ascii_bin not null,
    user_id char(36) character set ascii collate ascii_bin not null,
    event_type varchar(32) not null,
    note varchar(1000) not null default '',
    created_at timestamp not null default current_timestamp,
    primary key (id),
    key idx_purchase_request_events_request (request_id, created_at),
    constraint fk_purchase_request_events_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_purchase_request_events_request
        foreign key (request_id) references purchase_requests(id) on delete cascade,
    constraint fk_purchase_request_events_user
        foreign key (user_id) references app_users(id) on delete restrict
) engine = InnoDB;
