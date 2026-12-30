-- MySQL 8.0.16+ schema for a small, shared finance workspace.
-- Select your database in phpMyAdmin, then run this script. It is safe to rerun:
-- existing tables and records are retained, and the role check is updated in place.
-- The dashboard connects through api.php; do not connect browser code directly
-- to MySQL.

create table if not exists app_users (
    id char(36) character set ascii collate ascii_bin not null,
    email varchar(320) not null,
    display_name varchar(120) not null,
    password_hash varchar(255) not null,
    must_change_password tinyint(1) not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    unique key uq_app_users_email (email)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table if not exists organizations (
    id char(36) character set ascii collate ascii_bin not null,
    name varchar(255) not null,
    created_by char(36) character set ascii collate ascii_bin not null,
    dgc_delegation_active tinyint(1) not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    constraint fk_organizations_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table if not exists organization_members (
    organization_id char(36) character set ascii collate ascii_bin not null,
    user_id char(36) character set ascii collate ascii_bin not null,
    role varchar(32) not null default 'member',
    is_dgc_delegate tinyint(1) not null default 0,
    created_at timestamp not null default current_timestamp,
    primary key (organization_id, user_id),
    constraint chk_organization_members_role
        check (role in ('admin', 'accounts', 'hr', 'analytic_advisory', 'dgc', 'member')),
    constraint fk_organization_members_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_organization_members_user
        foreign key (user_id) references app_users(id) on delete cascade
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table if not exists financial_accounts (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    name varchar(255) not null,
    institution varchar(255),
    account_type varchar(16) not null default 'other',
    currency char(3) character set ascii not null default 'JMD',
    opening_balance decimal(14, 2) not null default 0,
    created_by char(36) character set ascii collate ascii_bin not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    unique key uq_financial_accounts_id_organization (id, organization_id),
    constraint chk_financial_accounts_type
        check (account_type in ('checking', 'savings', 'cash', 'other')),
    constraint chk_financial_accounts_opening_balance
        check (opening_balance >= 0),
    constraint fk_financial_accounts_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_financial_accounts_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table if not exists transactions (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    account_id char(36) character set ascii collate ascii_bin not null,
    entry_type varchar(16) not null,
    description varchar(500) not null,
    category varchar(255) not null,
    amount decimal(14, 2) not null,
    transaction_date date not null,
    status varchar(16) not null default 'completed',
    created_by char(36) character set ascii collate ascii_bin not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    key idx_transactions_organization_date (organization_id, transaction_date),
    constraint chk_transactions_entry_type
        check (entry_type in ('income', 'expense')),
    constraint chk_transactions_amount
        check (amount > 0),
    constraint chk_transactions_status
        check (status in ('pending', 'completed')),
    constraint fk_transactions_account_organization
        foreign key (account_id, organization_id)
        references financial_accounts(id, organization_id) on delete cascade,
    constraint fk_transactions_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table if not exists budgets (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    category varchar(255) not null,
    period_start date not null,
    period_end date not null,
    allocated_amount decimal(14, 2) not null,
    created_by char(36) character set ascii collate ascii_bin not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    unique key uq_budgets_period (organization_id, category, period_start, period_end),
    constraint chk_budgets_amount
        check (allocated_amount >= 0),
    constraint chk_budgets_period
        check (period_end >= period_start),
    constraint fk_budgets_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_budgets_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB;

create table if not exists petty_cash_entries (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    entry_type varchar(16) not null,
    description varchar(500) not null,
    amount decimal(14, 2) not null,
    transaction_date date not null,
    created_by char(36) character set ascii collate ascii_bin not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    key idx_petty_cash_organization_date (organization_id, transaction_date, created_at),
    constraint chk_petty_cash_entry_type
        check (entry_type in ('replenishment', 'expense')),
    constraint chk_petty_cash_amount
        check (amount > 0),
    constraint fk_petty_cash_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_petty_cash_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB;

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

create table if not exists department_code_budgets (
    organization_id char(36) character set ascii collate ascii_bin not null,
    department varchar(24) not null,
    financial_year_start smallint unsigned not null,
    coa_code varchar(32) character set ascii not null,
    coa_name varchar(255) not null,
    annual_amount decimal(14, 2) not null,
    updated_by char(36) character set ascii collate ascii_bin not null,
    updated_at timestamp not null default current_timestamp on update current_timestamp,
    primary key (organization_id, department, financial_year_start, coa_code),
    constraint chk_department_code_budgets_department
        check (department in ('hr', 'analytic_advisory')),
    constraint chk_department_code_budgets_year
        check (financial_year_start between 2000 and 9999),
    constraint chk_department_code_budgets_amount
        check (annual_amount >= 0),
    constraint fk_department_code_budgets_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_department_code_budgets_updated_by
        foreign key (updated_by) references app_users(id) on delete restrict
) engine = InnoDB;

create table if not exists department_monthly_code_budgets (
    organization_id char(36) character set ascii collate ascii_bin not null,
    department varchar(24) not null,
    month_start date not null,
    coa_code varchar(32) character set ascii not null,
    coa_name varchar(255) not null,
    monthly_amount decimal(14, 2) not null,
    updated_by char(36) character set ascii collate ascii_bin not null,
    updated_at timestamp not null default current_timestamp on update current_timestamp,
    primary key (organization_id, department, month_start, coa_code),
    constraint chk_department_monthly_code_budgets_department
        check (department in ('hr', 'analytic_advisory')),
    constraint chk_department_monthly_code_budgets_month
        check (dayofmonth(month_start) = 1),
    constraint chk_department_monthly_code_budgets_amount
        check (monthly_amount >= 0),
    constraint fk_department_monthly_code_budgets_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_department_monthly_code_budgets_updated_by
        foreign key (updated_by) references app_users(id) on delete restrict
) engine = InnoDB;

create table if not exists purchase_requests (
    id char(36) character set ascii collate ascii_bin not null,
    organization_id char(36) character set ascii collate ascii_bin not null,
    allocation_id char(36) character set ascii collate ascii_bin null,
    requested_by char(36) character set ascii collate ascii_bin not null,
    requester_role varchar(32) not null,
    allocation_department varchar(24) not null,
    requested_for date not null,
    report_month date not null,
    item_name varchar(255) not null,
    purpose varchar(1000) not null,
    amount decimal(14, 2) not null,
    week_1_amount decimal(14, 2) not null default 0,
    week_2_amount decimal(14, 2) not null default 0,
    week_3_amount decimal(14, 2) not null default 0,
    week_4_amount decimal(14, 2) not null default 0,
    week_5_amount decimal(14, 2) not null default 0,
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
    key idx_purchase_requests_org_month_department_code (organization_id, report_month, allocation_department, coa_code),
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

-- Add the first-login password-change flag to databases created before user management.
set @must_change_password_sql = if(
    exists (
        select 1
        from information_schema.columns
        where table_schema = database()
          and table_name = 'app_users'
          and column_name = 'must_change_password'
    ),
    'select 1',
    'alter table app_users add column must_change_password tinyint(1) not null default 0 after password_hash'
);
prepare add_must_change_password from @must_change_password_sql;
execute add_must_change_password;
deallocate prepare add_must_change_password;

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

-- Upgrade the role constraint with department and DGC roles.
set @drop_role_constraint_sql = if(
    exists (
        select 1
        from information_schema.table_constraints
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

set @report_month_column_sql = if(
    exists (
        select 1 from information_schema.columns
        where table_schema = database()
          and table_name = 'purchase_requests'
          and column_name = 'report_month'
    ),
    'select 1',
    'alter table purchase_requests add column report_month date null after requested_for'
);
prepare add_report_month_column from @report_month_column_sql;
execute add_report_month_column;
deallocate prepare add_report_month_column;

set @week_1_column_sql = if(
    exists (select 1 from information_schema.columns where table_schema = database() and table_name = 'purchase_requests' and column_name = 'week_1_amount'),
    'select 1',
    'alter table purchase_requests add column week_1_amount decimal(14, 2) not null default 0'
);
prepare add_week_1_column from @week_1_column_sql;
execute add_week_1_column;
deallocate prepare add_week_1_column;

set @week_2_column_sql = if(
    exists (select 1 from information_schema.columns where table_schema = database() and table_name = 'purchase_requests' and column_name = 'week_2_amount'),
    'select 1',
    'alter table purchase_requests add column week_2_amount decimal(14, 2) not null default 0'
);
prepare add_week_2_column from @week_2_column_sql;
execute add_week_2_column;
deallocate prepare add_week_2_column;

set @week_3_column_sql = if(
    exists (select 1 from information_schema.columns where table_schema = database() and table_name = 'purchase_requests' and column_name = 'week_3_amount'),
    'select 1',
    'alter table purchase_requests add column week_3_amount decimal(14, 2) not null default 0'
);
prepare add_week_3_column from @week_3_column_sql;
execute add_week_3_column;
deallocate prepare add_week_3_column;

set @week_4_column_sql = if(
    exists (select 1 from information_schema.columns where table_schema = database() and table_name = 'purchase_requests' and column_name = 'week_4_amount'),
    'select 1',
    'alter table purchase_requests add column week_4_amount decimal(14, 2) not null default 0'
);
prepare add_week_4_column from @week_4_column_sql;
execute add_week_4_column;
deallocate prepare add_week_4_column;

set @week_5_column_sql = if(
    exists (select 1 from information_schema.columns where table_schema = database() and table_name = 'purchase_requests' and column_name = 'week_5_amount'),
    'select 1',
    'alter table purchase_requests add column week_5_amount decimal(14, 2) not null default 0'
);
prepare add_week_5_column from @week_5_column_sql;
execute add_week_5_column;
deallocate prepare add_week_5_column;

update purchase_requests
set report_month = date_sub(requested_for, interval dayofmonth(requested_for) - 1 day)
where report_month is null;

update purchase_requests
set week_1_amount = amount
where week_1_amount = 0 and week_2_amount = 0 and week_3_amount = 0
  and week_4_amount = 0 and week_5_amount = 0;

alter table purchase_requests modify report_month date not null after requested_for;

-- Recreate the trigger so rerunning this script also installs the current definition.
drop trigger if exists add_organization_creator_after_insert;
create trigger add_organization_creator_after_insert
after insert on organizations
for each row
insert into organization_members (organization_id, user_id, role)
values (new.id, new.created_by, 'admin');
