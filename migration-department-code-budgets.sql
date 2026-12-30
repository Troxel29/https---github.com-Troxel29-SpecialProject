-- Safe to rerun. Adds annual per-code budgets for the HR and Analytic & Advisory groups.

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

set @request_code_index_sql = if(
    exists (
        select 1 from information_schema.statistics
        where table_schema = database()
          and table_name = 'purchase_requests'
          and index_name = 'idx_purchase_requests_org_month_department_code'
    ),
    'select 1',
    'alter table purchase_requests add index idx_purchase_requests_org_month_department_code (organization_id, report_month, allocation_department, coa_code)'
);
prepare add_request_code_index from @request_code_index_sql;
execute add_request_code_index;
deallocate prepare add_request_code_index;
