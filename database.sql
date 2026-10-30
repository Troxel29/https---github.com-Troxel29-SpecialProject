-- MySQL 8.0.16+ schema for a small, shared finance workspace.
-- Select your database in phpMyAdmin, then run this script once.
-- The dashboard connects through api.php; do not connect browser code directly
-- to MySQL.

create table app_users (
    id char(36) character set ascii collate ascii_bin not null,
    email varchar(320) not null,
    display_name varchar(120) not null,
    password_hash varchar(255) not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    unique key uq_app_users_email (email)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table organizations (
    id char(36) character set ascii collate ascii_bin not null,
    name varchar(255) not null,
    created_by char(36) character set ascii collate ascii_bin not null,
    created_at timestamp not null default current_timestamp,
    primary key (id),
    constraint fk_organizations_created_by
        foreign key (created_by) references app_users(id) on delete restrict
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table organization_members (
    organization_id char(36) character set ascii collate ascii_bin not null,
    user_id char(36) character set ascii collate ascii_bin not null,
    role varchar(16) not null default 'member',
    created_at timestamp not null default current_timestamp,
    primary key (organization_id, user_id),
    constraint chk_organization_members_role
        check (role in ('admin', 'member')),
    constraint fk_organization_members_organization
        foreign key (organization_id) references organizations(id) on delete cascade,
    constraint fk_organization_members_user
        foreign key (user_id) references app_users(id) on delete cascade
) engine = InnoDB default character set utf8mb4 collate utf8mb4_unicode_ci;

create table financial_accounts (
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

create table transactions (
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

create table budgets (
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

-- A new organization's creator is automatically added as its admin.
create trigger add_organization_creator_after_insert
after insert on organizations
for each row
insert into organization_members (organization_id, user_id, role)
values (new.id, new.created_by, 'admin');
