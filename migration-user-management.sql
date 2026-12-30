-- Safe to rerun on an existing database. Existing users and finance records are retained.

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

alter table organization_members modify role varchar(32) not null default 'member';
alter table organization_members
    add constraint chk_organization_members_role
    check (role in ('admin', 'accounts', 'hr', 'analytic_advisory', 'dgc', 'member'));
