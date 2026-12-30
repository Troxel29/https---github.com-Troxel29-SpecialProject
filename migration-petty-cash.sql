-- Safe to rerun on an existing database. It retains all existing finance records.

set @accounts_role_constraint_sql = if(
    exists (
        select 1
        from information_schema.table_constraints
        where constraint_schema = database()
          and table_name = 'organization_members'
          and constraint_name = 'chk_organization_members_role'
          and constraint_type = 'CHECK'
    ),
    'alter table organization_members drop constraint chk_organization_members_role, add constraint chk_organization_members_role check (role in (''admin'', ''accounts'', ''hr'', ''analytic_advisory'', ''dgc'', ''member''))',
    'alter table organization_members add constraint chk_organization_members_role check (role in (''admin'', ''accounts'', ''hr'', ''analytic_advisory'', ''dgc'', ''member''))'
);
prepare update_accounts_role_constraint from @accounts_role_constraint_sql;
execute update_accounts_role_constraint;
deallocate prepare update_accounts_role_constraint;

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
