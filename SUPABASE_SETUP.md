# Supabase setup

The dashboard uses Supabase Auth and the finance tables created by `database.sql`. New workspaces show empty values until accounts, transactions, and budgets are entered.

## Create the database

1. Create a Supabase account and a new project. Keep the database password private.
2. Open the project's **SQL Editor**. `database.sql` is PostgreSQL for Supabase; do not run it in phpMyAdmin or a MySQL database.
3. Open `database.sql` in this project, copy its contents into a new query in the Supabase SQL Editor, and run it once.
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

## Sign-in and access

Supabase does not show existing passwords. Use **Forgot password?** on the sign-in page to set a new one if needed. Do not create a second account if the person already appears under **Authentication > Users**.

For recovery emails to return to the app, configure **Authentication > URL Configuration** with the app's HTTP/HTTPS site URL and add that address to the allowed redirect URLs. A `file://` page cannot receive the recovery callback; use the configured site URL or serve the app locally over HTTP for testing.

Signing in authenticates a user; membership in `organization_members` grants access to an organization's records. Create the DGC Finance organization using the first user's ID as shown above, and add each additional user's ID to that organization. The dashboard reads and writes accounts, transactions, and budgets for the signed-in user's organization.

Never put a Supabase service-role key or a real database password in browser JavaScript or commit them to GitHub. The publishable key in the browser is intended for client-side use; row-level security protects the records. Use HTTPS when the project is hosted publicly.