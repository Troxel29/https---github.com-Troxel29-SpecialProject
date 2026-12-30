-- Safe to rerun. Adds monthly reporting and weekly request amounts.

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
