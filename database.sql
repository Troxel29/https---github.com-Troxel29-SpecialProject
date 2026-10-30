-- Supabase starter schema for a small, shared finance workspace.
-- PostgreSQL/Supabase only; this cannot be run in MySQL or phpMyAdmin.
-- Run this once in Supabase Dashboard > SQL Editor for a new project.

create table public.organizations (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    created_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
    created_at timestamptz not null default now()
);

create table public.organization_members (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    role text not null default 'member' check (role in ('admin', 'member')),
    created_at timestamptz not null default now(),
    primary key (organization_id, user_id)
);

create table public.financial_accounts (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    name text not null,
    institution text,
    account_type text not null default 'other'
        check (account_type in ('checking', 'savings', 'cash', 'other')),
    currency char(3) not null default 'JMD',
    opening_balance numeric(14, 2) not null default 0 check (opening_balance >= 0),
    created_by uuid not null references auth.users(id) default auth.uid(),
    created_at timestamptz not null default now(),
    unique (id, organization_id)
);

create table public.transactions (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    account_id uuid not null,
    entry_type text not null check (entry_type in ('income', 'expense')),
    description text not null,
    category text not null,
    amount numeric(14, 2) not null check (amount > 0),
    transaction_date date not null default current_date,
    status text not null default 'completed' check (status in ('pending', 'completed')),
    created_by uuid not null references auth.users(id) default auth.uid(),
    created_at timestamptz not null default now(),
    foreign key (account_id, organization_id)
        references public.financial_accounts(id, organization_id) on delete cascade
);

create table public.budgets (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    category text not null,
    period_start date not null,
    period_end date not null,
    allocated_amount numeric(14, 2) not null check (allocated_amount >= 0),
    created_by uuid not null references auth.users(id) default auth.uid(),
    created_at timestamptz not null default now(),
    check (period_end >= period_start),
    unique (organization_id, category, period_start, period_end)
);

-- These helper functions let row-level security check team membership
-- without exposing the membership table to unauthenticated visitors.
create or replace function public.is_finance_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.organization_members
        where organization_id = target_organization_id
          and user_id = (select auth.uid())
    );
$$;

create or replace function public.is_finance_admin(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.organization_members
        where organization_id = target_organization_id
          and user_id = (select auth.uid())
          and role = 'admin'
    );
$$;

-- The person who creates an organization automatically becomes its admin.
create or replace function public.add_organization_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.organization_members (organization_id, user_id, role)
    values (new.id, new.created_by, 'admin');
    return new;
end;
$$;

create trigger add_organization_creator_after_insert
after insert on public.organizations
for each row execute function public.add_organization_creator();

revoke all on function public.is_finance_member(uuid) from public, anon;
revoke all on function public.is_finance_admin(uuid) from public, anon;
grant execute on function public.is_finance_member(uuid) to authenticated;
grant execute on function public.is_finance_admin(uuid) to authenticated;
revoke all on function public.add_organization_creator() from public, anon, authenticated;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.financial_accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;

create policy "Members can view their organization"
on public.organizations for select to authenticated
using (public.is_finance_member(id));

create policy "Signed-in users can create an organization for themselves"
on public.organizations for insert to authenticated
with check (created_by = (select auth.uid()));

create policy "Admins can update their organization"
on public.organizations for update to authenticated
using (public.is_finance_admin(id))
with check (public.is_finance_admin(id));

create policy "Members can view the team list"
on public.organization_members for select to authenticated
using (public.is_finance_member(organization_id));

create policy "Admins can add team members"
on public.organization_members for insert to authenticated
with check (public.is_finance_admin(organization_id));

create policy "Admins can change team membership"
on public.organization_members for update to authenticated
using (public.is_finance_admin(organization_id))
with check (public.is_finance_admin(organization_id));

create policy "Admins can remove team members"
on public.organization_members for delete to authenticated
using (public.is_finance_admin(organization_id));

create policy "Team members can manage financial accounts"
on public.financial_accounts for all to authenticated
using (public.is_finance_member(organization_id))
with check (public.is_finance_member(organization_id));

create policy "Team members can manage transactions"
on public.transactions for all to authenticated
using (public.is_finance_member(organization_id))
with check (public.is_finance_member(organization_id));

create policy "Team members can manage budgets"
on public.budgets for all to authenticated
using (public.is_finance_member(organization_id))
with check (public.is_finance_member(organization_id));

grant select, insert, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;
grant select, insert, update, delete on public.financial_accounts to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.budgets to authenticated;