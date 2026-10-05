# Supabase setup

This project currently shows sample dashboard data. The SQL file creates the database structure and access rules; it does not connect the dashboard to Supabase yet.

## Create the database

1. Create a Supabase account and a new project. Keep the database password private.
2. Open the project's **SQL Editor**.
3. Open `database.sql` in this project, copy its contents into a new SQL query, and run it once.
4. In **Authentication**, create or sign up your first user. Supabase manages that user's email and password.
5. In the SQL Editor, create the shared finance organization using that user's ID:

```sql
insert into public.organizations (name, created_by)
values ('DGC Finance', 'PASTE-FIRST-USER-UUID-HERE');
```

The database automatically makes that user an organization admin. To find the UUID, use **Authentication > Users** in the Supabase dashboard.

## Add another user

Create the person's account in **Authentication > Users**, then have an organization admin add them to the team. Get the organization ID and new user's ID from the Supabase dashboard, then run:

```sql
insert into public.organization_members (organization_id, user_id, role)
values ('PASTE-ORGANIZATION-UUID-HERE', 'PASTE-USER-UUID-HERE', 'member');
```

Team members can access records for their organization. Row-level security in `database.sql` blocks anonymous visitors and users who are not members.

## Important next step

The dashboard is not connected to these tables yet, and its displayed amounts are still examples. A later step is adding Supabase sign-in, password reset, and loading/saving data from the dashboard. Never put a Supabase service-role key or a real database password in browser JavaScript or commit them to GitHub. Use HTTPS when the project is hosted publicly; HTTPS protects data in transit, while authentication and database access rules control who can see or change it.