# XAMPP setup

The dashboard uses PHP sessions and a PHP API to access MySQL. The browser never connects directly to MySQL.

## 1. Put the project under Apache

Copy this project folder into XAMPP's `htdocs` directory, for example `C:\xampp\htdocs\FinancialManagementSystem`. Start **Apache** and **MySQL** in the XAMPP Control Panel. Open the project at `http://localhost/FinancialManagementSystem/`; do not open `index.html` directly as a file.

## 2. Create and configure the database

1. Open `http://localhost/phpmyadmin/` and create a database named `financial_management`.
2. Select that database, open its **SQL** tab, and run `database.sql` once.
3. Copy `config.example.php` to `config.local.php` in the project root and set the database name, user, and password to match your local MySQL setup. The XAMPP defaults are database `financial_management`, user `root`, and an empty password.
4. Keep `config.local.php` private; it is excluded from Git.

The SQL script requires MySQL 8.0.16 or later, or MariaDB 10.2.1 or later (common in XAMPP). Apache must have PHP 8.0+, PDO MySQL, and mbstring enabled. The organization trigger automatically adds the creator as its admin.

If you already ran an earlier version of this project's SQL, do not run the new script over existing tables. Back up the database first. For an empty test database, drop and recreate it before importing the current schema; if it contains data you need, make a migration plan instead of dropping it.

## 3. Create the first account

Open the app URL and choose **Create account**. Registration creates a MySQL user and a new private finance workspace. The current dashboard supports one active organization per user. To move a new user into a shared workspace, first remove their membership in their empty personal workspace, then add them to the shared organization:

```sql
select id, email from app_users;
select id, name from organizations;

delete from organization_members
where organization_id = 'PERSONAL-ORGANIZATION-UUID'
  and user_id = 'USER-UUID';

insert into organization_members (organization_id, user_id, role)
values ('SHARED-ORGANIZATION-UUID', 'USER-UUID', 'member');
```

Find the personal organization ID with `select id, name from organizations where created_by = 'USER-UUID';`. Only remove the membership for the new user's empty personal workspace; deleting the organization itself would delete its finance records. Only add trusted users. The API checks organization membership for workspace reads and writes.

Supabase users, passwords, and finance records are not automatically copied. Create new accounts in the XAMPP app and add or import finance data separately.

## Password resets

Password reset email is not configured for this local XAMPP setup. If a user forgets their password, ask the administrator to reset it. Passwords are stored as hashes; never store a plain-text password in MySQL.

## Deployment

This setup is intended for local development. Before exposing the app publicly, configure HTTPS, a non-root MySQL account with access only to this database, and a production-grade PHP/Apache deployment. Do not publish `config.local.php` or expose phpMyAdmin to the public internet.
