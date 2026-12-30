# XAMPP setup

The dashboard uses PHP sessions and a PHP API to access MySQL. The browser never connects directly to MySQL.

## 1. Put the project under Apache

Copy this project folder into XAMPP's `htdocs` directory, for example `C:\xampp\htdocs\FinancialManagementSystem`. Start **Apache** and **MySQL** in the XAMPP Control Panel. Open the project at `http://localhost/FinancialManagementSystem/`; do not open `index.html` directly as a file.

## 2. Create and configure the database

1. Open `http://localhost/phpmyadmin/` and create a database named `financial_management`.
2. Select that database, open its **SQL** tab, and run `database.sql`.
3. Copy `config.example.php` to `config.local.php` in the project root and set the database name, user, and password to match your local MySQL setup. The XAMPP defaults are database `financial_management`, user `root`, and an empty password.
4. Keep `config.local.php` private; it is excluded from Git.

The SQL script requires MySQL 8.0.16 or later, or MariaDB 10.2.1 or later (common in XAMPP). Apache must have PHP 8.0+, PDO MySQL, and mbstring enabled. The organization trigger automatically adds the creator as its admin.

`database.sql` is safe to rerun on an existing database: it creates missing tables, retains existing records, updates the supported-role constraint, adds the role/delegation columns when missing, and refreshes the organization-creator trigger. It does not delete finance data.

Alternatively, for an existing database, run `migration-petty-cash.sql` in phpMyAdmin. It is also safe to rerun and retains existing records. To let the Accounts user record petty-cash activity, set that user's membership role to `accounts`:

```sql
update organization_members
set role = 'accounts'
where organization_id = 'SHARED-ORGANIZATION-UUID'
  and user_id = 'ACCOUNTS-USER-UUID';
```

Keep other staff at `member` for view-only petty-cash access. Only the `accounts` role can add petty-cash activity.

Accounts records each cash replenishment and expense on the Petty Cash page. The app shows the running balance to all organization members and rejects expenses larger than the available balance. Entries are retained as an activity history; the Procurement navigation link opens the DGC procurement system in a new tab.

For an existing database, upload the updated application files and run `migration-user-management.sql`, `migration-finance-workflow.sql`, `migration-monthly-cashflow-report.sql`, `migration-department-code-budgets.sql`, and `migration-monthly-code-budgets.sql` in phpMyAdmin. These scripts are safe to rerun and retain existing user and finance records. The workflow migration adds HR and Analytic & Advisory roles, department allocations, request-review records, and alternate-approver support. The cash-flow migration adds a report month and five weekly amounts to each request; it places an existing request's full amount in Week 1 so the historical request remains represented. The code-budget migration adds Accounts-managed annual budgets for each code and department, using April–March financial years. The monthly-code-budget migration adds the monthly account-code breakdown storage used by the allocation form.

The supported roles are IT Administrator, Accounts, HR, Analytic & Advisory, DGC leadership, and View-only member. Public account creation is disabled. Only an IT Administrator can create staff logins, add existing accounts, assign roles, reset passwords, or remove workspace access. Temporary passwords are shown only once and must be changed at first sign-in; share them privately. The app does not email credentials. Removing workspace access does not delete the person’s login or finance records.

Accounts uploads each monthly HR or Analytic & Advisory allocation by entering one or more Chart of Accounts lines in the allocation form. The five primary categories appear first, and specific codes (such as electricity or salary) can also be searched and added. The system sums the code amounts and saves that total as the department allocation; it also shows each code's amount, requests committed, and remaining balance. Allocation dates must fall within one calendar month. Monthly allocation balances are hidden from view-only members. Accounts also maintains each department's annual amount by account code. Annual code budgets are viewable by organization members, but only Accounts can update them. Financial years run April 1 through March 31. HR, Accounts, and IT requests use the HR allocation; Analytic & Advisory requests and DGC leadership requests use the Analytic & Advisory allocation. Staff select a report month, enter the amount needed in each applicable week, and choose a code from search suggestions; the total and current-year code balance are calculated from submitted requests. Authorized users can preview and download separate HR & IT and Analytic & Advisory & DGC worksheets, with the same account-code rows, annual budget, prior year-to-date requests, monthly weekly amounts, and remaining annual balance. The workbook is an internal Accounts handoff, not the final monthly report sent to the Ministry of Finance. Staff can submit an early funding assessment for Accounts to determine whether money is available or additional funds are needed. Early assessment is not purchase approval.

Standard purchase review and purchasing responsibility are:

1. IT and Accounts requests pass through HR; HR requests go directly to Accounts; Analytic & Advisory, DGC, and view-only member requests go to Accounts.
2. Accounts checks the available allocation and confirms the suggested Chart of Accounts code.
3. DGC leadership approves or rejects the purchase.
4. If DGC leadership is unavailable, an IT Administrator designates the Deputy Government Chemist's Analytic & Advisory account as the alternate in User management. DGC leadership activates or deactivates the delegation from the Requests & allocations page. The alternate can approve while delegation is active; a DGC leadership user's own request is checked by Accounts and can only receive final approval from that alternate.
5. After approval, the responsible staff carry out purchasing under the organization's procurement rules. The app does not make purchases. Accounts records the payment with its payment, voucher, or procurement reference; the amount remains committed against that department allocation.

The in-app code suggestions use the available extract from the December 2013 Chart of Accounts manual; they are suggestions, not a guarantee of current policy. Accounts must confirm the code before the request reaches DGC. View-only members can submit requests and track their own request status, but cannot view department allocations or review requests.

## 3. Create the first IT Administrator

Public self-registration is disabled. For a brand-new installation, a trusted database administrator must bootstrap the first IT Administrator directly in MySQL; the organization-insert trigger assigns that creator the administrator role. Generate a password hash with PHP CLI (substitute a one-time temporary password):

```powershell
C:\xamppv3\php\php.exe -r "echo password_hash('REPLACE_WITH_TEMPORARY_PASSWORD', PASSWORD_DEFAULT), PHP_EOL;"
```

In phpMyAdmin, select the application database and run the following after replacing the email, name, and hash:

```sql
set @first_admin_id = uuid();
insert into app_users (id, email, display_name, password_hash, must_change_password)
values (@first_admin_id, 'it.admin@example.gov.jm', 'IT Administrator', 'REPLACE_WITH_PASSWORD_HASH', 1);

insert into organizations (id, name, created_by)
values (uuid(), 'DGC Finance', @first_admin_id);
```

The trigger creates the administrator membership. Sign in and change the temporary password immediately. For an existing installation, sign in with the current IT Administrator account instead. Thereafter, create staff logins and assign their roles from **User management**; no other user can create an account through the app.

An existing account’s empty personal workspace is safely unassigned when it is added. If that workspace contains finance records, the app refuses to move it; preserve or transfer those records before changing the membership.

Supabase users, passwords, and finance records are not automatically copied. Create new accounts in the XAMPP app and add or import finance data separately.

## Password resets

Password reset email is not configured. If a user forgets their password, an administrator can use **User management → Reset password**, then privately share the one-time temporary password. The user must change it at first sign-in. Passwords are stored as hashes; never store or share a permanent password.

## Deployment

This setup is intended for local development. Before exposing the app publicly, configure HTTPS, a non-root MySQL account with access only to this database, and a production-grade PHP/Apache deployment. Do not publish `config.local.php` or expose phpMyAdmin to the public internet.
