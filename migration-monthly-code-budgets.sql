-- Safe to rerun. Adds monthly per-code budgets maintained by Accounts.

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
