<?php
declare(strict_types=1);

ini_set('session.use_strict_mode', '1');
ini_set('session.cookie_httponly', '1');
ini_set('session.cookie_samesite', 'Strict');
session_set_cookie_params([
    'httponly' => true,
    'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'samesite' => 'Strict',
    'path' => '/',
]);
session_start();

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function respond(int $status, array $data): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_SLASHES);
    exit;
}

$action = $_GET['action'] ?? '';
if ($action === 'signup') {
    respond(403, ['error' => 'New accounts can only be created by an IT Administrator.']);
}

function request_data(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }

    try {
        $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        respond(400, ['error' => 'Request body must be valid JSON.']);
    }

    if (!is_array($data)) {
        respond(400, ['error' => 'Request body must be a JSON object.']);
    }
    return $data;
}

function require_method(string $method): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        header('Allow: ' . $method);
        respond(405, ['error' => 'Method not allowed.']);
    }
}

function verify_request_origin(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin === '') {
        return;
    }

    $expectedScheme = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https' : 'http';
    $expected = $expectedScheme . '://' . ($_SERVER['HTTP_HOST'] ?? '');
    if (!hash_equals(strtolower($expected), strtolower($origin))) {
        respond(403, ['error' => 'Cross-origin requests are not allowed.']);
    }
}

function verify_csrf(): void
{
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $expected = $_SESSION['csrf_token'] ?? '';
    if ($provided === '' || $expected === '' || !hash_equals($expected, $provided)) {
        respond(403, ['error' => 'Your session expired. Reload the page and try again.']);
    }
}

function signed_in_user(): array
{
    if (!isset($_SESSION['user_id'])) {
        respond(401, ['error' => 'Please sign in to continue.']);
    }
    return [
        'id' => $_SESSION['user_id'],
        'email' => $_SESSION['email'],
        'display_name' => $_SESSION['display_name'],
        'must_change_password' => (bool) ($_SESSION['must_change_password'] ?? false),
    ];
}

function temporary_password(): string
{
    return rtrim(strtr(base64_encode(random_bytes(24)), '+/', '-_'), '=');
}

function uuid(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4) . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20);
}

function required_text(array $data, string $key, int $maxLength): string
{
    $value = $data[$key] ?? null;
    if (!is_string($value)) {
        respond(422, ['error' => "Invalid $key."]);
    }
    $value = trim($value);
    if ($value === '' || mb_strlen($value) > $maxLength) {
        respond(422, ['error' => "Invalid $key."]);
    }
    return $value;
}

function valid_date(array $data, string $key): string
{
    $value = $data[$key] ?? null;
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        respond(422, ['error' => "Invalid $key."]);
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    if (!$date || $date->format('Y-m-d') !== $value) {
        respond(422, ['error' => "Invalid $key."]);
    }
    return $value;
}

function valid_month(array $data, string $key): string
{
    $value = $data[$key] ?? null;
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}$/', $value)) {
        respond(422, ['error' => "Invalid $key."]);
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m', $value);
    if (!$date || $date->format('Y-m') !== $value) {
        respond(422, ['error' => "Invalid $key."]);
    }
    return $date->format('Y-m-01');
}

function valid_amount(array $data, string $key, bool $allowZero): string
{
    $value = $data[$key] ?? null;
    if (!is_string($value) && !is_int($value) && !is_float($value)) {
        respond(422, ['error' => "Invalid $key."]);
    }
    $value = (string) $value;
    if (!preg_match('/^\d{1,12}(?:\.\d{1,2})?$/', $value) || (!$allowZero && (float) $value <= 0)) {
        respond(422, ['error' => "Invalid $key."]);
    }
    return $value;
}

function amount_to_cents(string $amount): int
{
    $parts = explode('.', $amount, 2);
    return ((int) $parts[0] * 100) + (int) str_pad($parts[1] ?? '', 2, '0');
}

function amount_from_cents(int $amount): string
{
    return intdiv($amount, 100) . '.' . str_pad((string) ($amount % 100), 2, '0', STR_PAD_LEFT);
}

try {
    $configPath = __DIR__ . '/config.local.php';
    if (!is_file($configPath)) {
        respond(503, ['error' => 'Database configuration is missing. Copy config.example.php to config.local.php and update its settings.']);
    }

    $config = require $configPath;
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $config['db_host'], $config['db_name']);
    $pdo = new PDO($dsn, $config['db_user'], $config['db_password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    if ($action === 'session') {
        require_method('GET');
        if (!isset($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        $user = null;
        if (isset($_SESSION['user_id'])) {
            $passwordState = $pdo->prepare('select must_change_password from app_users where id = :user_id');
            $passwordState->execute(['user_id' => $_SESSION['user_id']]);
            $mustChangePassword = $passwordState->fetchColumn();
            if ($mustChangePassword === false) {
                $_SESSION = [];
                $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
            } else {
                $_SESSION['must_change_password'] = (bool) $mustChangePassword;
                $user = signed_in_user();
            }
        }
        respond(200, ['csrf_token' => $_SESSION['csrf_token'], 'user' => $user]);
    }

    if (!in_array($action, [
        'signin', 'signout', 'change-password', 'workspace', 'users',
        'user-management', 'records', 'allocation-management', 'code-budget-management', 'requests',
        'request-actions', 'approval-delegation', 'monthly-report'
    ], true)) {
        respond(404, ['error' => 'Unknown API action.']);
    }

    verify_request_origin();
    if (in_array($action, [
        'signin', 'signout', 'change-password', 'user-management',
        'records', 'allocation-management', 'code-budget-management', 'request-actions', 'approval-delegation'
    ], true)) {
        require_method('POST');
        verify_csrf();
    } else {
        require_method('GET');
    }

    if ($action === 'signin') {
        $data = request_data();
        $emailInput = $data['email'] ?? null;
        $password = $data['password'] ?? null;
        if (!is_string($emailInput) || !is_string($password)) {
            respond(401, ['error' => 'Email or password is incorrect.']);
        }
        $email = strtolower(trim($emailInput));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 320) {
            respond(401, ['error' => 'Email or password is incorrect.']);
        }
        $statement = $pdo->prepare('
            select id, email, display_name, password_hash, must_change_password
            from app_users
            where email = :email
            limit 1
        ');
        $statement->execute(['email' => $email]);
        $user = $statement->fetch();
        if (!$user || !password_verify($password, $user['password_hash'])) {
            respond(401, ['error' => 'Email or password is incorrect.']);
        }

        session_regenerate_id(true);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        $_SESSION['user_id'] = $user['id'];
        $_SESSION['email'] = $user['email'];
        $_SESSION['display_name'] = $user['display_name'];
        $_SESSION['must_change_password'] = (bool) $user['must_change_password'];
        respond(200, ['csrf_token' => $_SESSION['csrf_token'], 'user' => signed_in_user()]);
    }

    if ($action === 'signout') {
        $_SESSION = [];
        session_regenerate_id(true);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        respond(200, [
            'success' => true,
            'csrf_token' => $_SESSION['csrf_token'],
        ]);
    }

    if ($action === 'change-password') {
        $user = signed_in_user();
        $data = request_data();
        $password = $data['password'] ?? null;
        if (!is_string($password) || strlen($password) < 12 || strlen($password) > 72) {
            respond(422, ['error' => 'Choose a password between 12 and 72 bytes.']);
        }
        $statement = $pdo->prepare('
            update app_users
            set password_hash = :password_hash, must_change_password = 0
            where id = :user_id
        ');
        $statement->execute([
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
            'user_id' => $user['id'],
        ]);
        $_SESSION['must_change_password'] = false;
        respond(200, ['success' => true, 'user' => signed_in_user()]);
    }

    $user = signed_in_user();
    $passwordState = $pdo->prepare('select must_change_password from app_users where id = :user_id');
    $passwordState->execute(['user_id' => $user['id']]);
    $mustChangePassword = $passwordState->fetchColumn();
    if ($mustChangePassword === false) {
        respond(401, ['error' => 'Please sign in to continue.']);
    }
    $_SESSION['must_change_password'] = (bool) $mustChangePassword;
    $user['must_change_password'] = (bool) $mustChangePassword;
    if ($user['must_change_password']) {
        respond(403, ['error' => 'Change your temporary password before continuing.', 'must_change_password' => true]);
    }
    $membershipQuery = $pdo->prepare('
        select organization_id, role
        from organization_members
        where user_id = :user_id
        order by created_at
        limit 1
    ');
    $membershipQuery->execute(['user_id' => $user['id']]);
    $membership = $membershipQuery->fetch() ?: null;

    if ($action === 'workspace') {
        if (!$membership) {
            respond(200, [
                'user' => $user,
                'membership' => null,
                'accounts' => [],
                'transactions' => [],
                'budgets' => [],
                'petty_cash' => [],
                'allocations' => [],
                'code_budgets' => [],
                'monthly_code_budgets' => [],
                'requests' => [],
                'delegation' => ['active' => false, 'alternate_name' => null],
            ]);
        }
        $organizationId = $membership['organization_id'];
        $codeBudgetQuery = $pdo->prepare('
            select budget.department, budget.financial_year_start, budget.coa_code,
                   budget.coa_name, budget.annual_amount,
                   coalesce(requests.used_amount, 0) as used_amount,
                   budget.annual_amount - coalesce(requests.used_amount, 0) as remaining_amount
            from department_code_budgets budget
            left join (
                select allocation_department, coa_code,
                       case when month(report_month) < 4 then year(report_month) - 1
                            else year(report_month) end as financial_year_start,
                       sum(amount) as used_amount
                from purchase_requests
                where organization_id = :request_organization_id and status <> \'rejected\'
                group by allocation_department, coa_code, financial_year_start
            ) requests
              on requests.allocation_department = budget.department
             and requests.coa_code = budget.coa_code
             and requests.financial_year_start = budget.financial_year_start
            where budget.organization_id = :budget_organization_id
            order by budget.financial_year_start desc, budget.department, budget.coa_code
        ');
        $codeBudgetQuery->execute([
            'request_organization_id' => $organizationId,
            'budget_organization_id' => $organizationId,
        ]);
        $codeBudgets = $codeBudgetQuery->fetchAll();
        $monthlyCodeBudgets = [];
        if ($membership['role'] !== 'member') {
            $monthlyCodeBudgetQuery = $pdo->prepare('
                select budget.month_start, budget.department, budget.coa_code, budget.coa_name,
                       budget.monthly_amount,
                       coalesce(requests.committed_amount, 0) as committed_amount,
                       budget.monthly_amount - coalesce(requests.committed_amount, 0) as remaining_amount
                from department_monthly_code_budgets budget
                left join (
                    select allocation_department, report_month, coa_code, sum(amount) as committed_amount
                    from purchase_requests
                    where organization_id = :request_organization_id and status <> \'rejected\'
                    group by allocation_department, report_month, coa_code
                ) requests
                  on requests.allocation_department = budget.department
                 and requests.report_month = budget.month_start
                 and requests.coa_code = budget.coa_code
                where budget.organization_id = :budget_organization_id
                order by budget.month_start desc, budget.department, budget.coa_code
            ');
            $monthlyCodeBudgetQuery->execute([
                'request_organization_id' => $organizationId,
                'budget_organization_id' => $organizationId,
            ]);
            $monthlyCodeBudgets = $monthlyCodeBudgetQuery->fetchAll();
        }
        $membership['can_manage_petty_cash'] = $membership['role'] === 'accounts';
        $membership['can_manage_users'] = $membership['role'] === 'admin';
        $membership['is_dgc_delegate'] = false;
        $membershipDetails = $pdo->prepare('
            select is_dgc_delegate
            from organization_members
            where organization_id = :organization_id and user_id = :user_id
        ');
        $membershipDetails->execute(['organization_id' => $organizationId, 'user_id' => $user['id']]);
        $membership['is_dgc_delegate'] = (bool) $membershipDetails->fetchColumn();
        $accountsQuery = $pdo->prepare('select * from financial_accounts where organization_id = :organization_id order by created_at desc');
        $transactionsQuery = $pdo->prepare('select * from transactions where organization_id = :organization_id order by transaction_date desc');
        $budgetsQuery = $pdo->prepare('select * from budgets where organization_id = :organization_id order by period_start desc');
        $pettyCashQuery = $pdo->prepare('
            select petty_cash_entries.*, app_users.display_name as created_by_name
            from petty_cash_entries
            join app_users on app_users.id = petty_cash_entries.created_by
            where petty_cash_entries.organization_id = :organization_id
            order by petty_cash_entries.transaction_date desc, petty_cash_entries.created_at desc
        ');
        foreach ([$accountsQuery, $transactionsQuery, $budgetsQuery, $pettyCashQuery] as $query) {
            $query->execute(['organization_id' => $organizationId]);
        }
        $allocations = [];
        $requests = [];
        $delegation = ['active' => false, 'alternate_name' => null];
        if ($membership['role'] !== 'member') {
            $allocationQuery = $pdo->prepare('
                select allocation.*,
                       coalesce(reservations.reserved_amount, 0) as reserved_amount,
                       allocation.allocated_amount - coalesce(reservations.reserved_amount, 0) as available_amount
                from department_allocations allocation
                left join (
                    select allocation_id, sum(amount) as reserved_amount
                    from purchase_requests
                    where status in (\'hr_review\', \'accounts_review\', \'dgc_approval\', \'approved\', \'paid\')
                      and allocation_id is not null
                    group by allocation_id
                ) reservations on reservations.allocation_id = allocation.id
                where allocation.organization_id = :organization_id
                order by allocation.period_start desc, allocation.department
            ');
            $allocationQuery->execute(['organization_id' => $organizationId]);
            $allocations = $allocationQuery->fetchAll();

            $delegationQuery = $pdo->prepare('
                select organizations.dgc_delegation_active,
                       delegate.display_name as alternate_name
                from organizations
                left join organization_members alternate
                    on alternate.organization_id = organizations.id and alternate.is_dgc_delegate = 1
                left join app_users delegate on delegate.id = alternate.user_id
                where organizations.id = :organization_id
            ');
            $delegationQuery->execute(['organization_id' => $organizationId]);
            $delegationRow = $delegationQuery->fetch();
            if ($delegationRow) {
                $delegation = [
                    'active' => (bool) $delegationRow['dgc_delegation_active'],
                    'alternate_name' => $delegationRow['alternate_name'],
                ];
            }
        }
        $requestFilter = $membership['role'] === 'member'
            ? ' and purchase_requests.requested_by = :user_id'
            : '';
        $requestQuery = $pdo->prepare('
            select purchase_requests.*,
                   requester.display_name as requester_name,
                   (
                       select request_event.note
                       from purchase_request_events request_event
                       where request_event.request_id = purchase_requests.id
                       order by request_event.created_at desc, request_event.id desc
                       limit 1
                   ) as latest_note,
                   (
                       select actor_membership.role
                       from purchase_request_events request_event
                       left join organization_members actor_membership
                         on actor_membership.organization_id = request_event.organization_id
                        and actor_membership.user_id = request_event.user_id
                       where request_event.request_id = purchase_requests.id
                       order by request_event.created_at desc, request_event.id desc
                       limit 1
                   ) as latest_actor_role
            from purchase_requests
            join app_users requester on requester.id = purchase_requests.requested_by
            where purchase_requests.organization_id = :organization_id' . $requestFilter . '
            order by purchase_requests.created_at desc
        ');
        $requestParameters = ['organization_id' => $organizationId];
        if ($membership['role'] === 'member') {
            $requestParameters['user_id'] = $user['id'];
        }
        $requestQuery->execute($requestParameters);
        $requests = $requestQuery->fetchAll();
        foreach ($requests as &$requestRecord) {
            $requestRecord['is_early_request'] = (bool) $requestRecord['is_early_request'];
        }
        unset($requestRecord);
        respond(200, [
            'user' => $user,
            'membership' => $membership,
            'accounts' => $accountsQuery->fetchAll(),
            'transactions' => $transactionsQuery->fetchAll(),
            'budgets' => $budgetsQuery->fetchAll(),
            'petty_cash' => $pettyCashQuery->fetchAll(),
            'allocations' => $allocations,
            'code_budgets' => $codeBudgets,
            'monthly_code_budgets' => $monthlyCodeBudgets,
            'requests' => $requests,
            'delegation' => $delegation,
        ]);
    }

    if ($action === 'requests') {
        if (!$membership) {
            respond(403, ['error' => 'This account is not assigned to a finance organization.']);
        }
        $requestFilter = $membership['role'] === 'member'
            ? ' and purchase_requests.requested_by = :user_id'
            : '';
        $statement = $pdo->prepare('
            select purchase_requests.*,
                   requester.display_name as requester_name,
                   (
                       select request_event.note
                       from purchase_request_events request_event
                       where request_event.request_id = purchase_requests.id
                       order by request_event.created_at desc, request_event.id desc
                       limit 1
                   ) as latest_note,
                   (
                       select actor_membership.role
                       from purchase_request_events request_event
                       left join organization_members actor_membership
                         on actor_membership.organization_id = request_event.organization_id
                        and actor_membership.user_id = request_event.user_id
                       where request_event.request_id = purchase_requests.id
                       order by request_event.created_at desc, request_event.id desc
                       limit 1
                   ) as latest_actor_role
            from purchase_requests
            join app_users requester on requester.id = purchase_requests.requested_by
            where purchase_requests.organization_id = :organization_id' . $requestFilter . '
            order by purchase_requests.created_at desc
        ');
        $requestParameters = ['organization_id' => $membership['organization_id']];
        if ($membership['role'] === 'member') {
            $requestParameters['user_id'] = $user['id'];
        }
        $statement->execute($requestParameters);
        $requests = $statement->fetchAll();
        foreach ($requests as &$requestRecord) {
            $requestRecord['is_early_request'] = (bool) $requestRecord['is_early_request'];
        }
        unset($requestRecord);
        respond(200, ['requests' => $requests]);
    }

    if ($action === 'monthly-report') {
        if (!$membership || !in_array($membership['role'], ['admin', 'accounts', 'hr', 'analytic_advisory', 'dgc'], true)) {
            respond(403, ['error' => 'Your role is not permitted to view monthly reports.']);
        }
        $reportMonth = valid_month($_GET, 'month');
        $reportDate = new DateTimeImmutable($reportMonth);
        $financialYearStart = (int) $reportDate->format('Y') - ((int) $reportDate->format('n') < 4 ? 1 : 0);
        $financialYearStartDate = sprintf('%04d-04-01', $financialYearStart);
        $reportMonthStart = $reportDate->format('Y-m-01');
        $codeBudgetQuery = $pdo->prepare('
            select department, coa_code, coa_name, annual_amount
            from department_code_budgets
            where organization_id = :organization_id
              and financial_year_start = :financial_year_start
            order by department, coa_code
        ');
        $codeBudgetQuery->execute([
            'organization_id' => $membership['organization_id'],
            'financial_year_start' => $financialYearStart,
        ]);
        $yearToDateQuery = $pdo->prepare('
            select allocation_department as department, coa_code, max(coa_name) as coa_name, sum(amount) as used_amount
            from purchase_requests
            where organization_id = :organization_id
              and report_month >= :financial_year_start
              and report_month < :report_month
              and status <> \'rejected\'
            group by allocation_department, coa_code
            order by allocation_department, coa_code
        ');
        $yearToDateQuery->execute([
            'organization_id' => $membership['organization_id'],
            'financial_year_start' => $financialYearStartDate,
            'report_month' => $reportMonthStart,
        ]);
        $statement = $pdo->prepare('
            select allocation_department, item_name, purpose, coa_code, coa_name, amount,
                   week_1_amount, week_2_amount, week_3_amount, week_4_amount, week_5_amount,
                   status
            from purchase_requests
            where organization_id = :organization_id and report_month = :report_month
            order by allocation_department, coa_code, created_at
        ');
        $statement->execute([
            'organization_id' => $membership['organization_id'],
            'report_month' => $reportMonth,
        ]);
        respond(200, [
            'report_month' => $reportMonth,
            'financial_year_start' => $financialYearStart,
            'code_budgets' => $codeBudgetQuery->fetchAll(),
            'year_to_date' => $yearToDateQuery->fetchAll(),
            'requests' => $statement->fetchAll(),
        ]);
    }

    if ($action === 'users') {
        if (!$membership || $membership['role'] !== 'admin') {
            respond(403, ['error' => 'Only an IT Administrator can manage user access.']);
        }
        $statement = $pdo->prepare('
            select app_users.id, app_users.email, app_users.display_name, app_users.created_at,
                   organization_members.role, organization_members.is_dgc_delegate
            from organization_members
            join app_users on app_users.id = organization_members.user_id
            where organization_members.organization_id = :organization_id
            order by app_users.display_name, app_users.email
        ');
        $statement->execute(['organization_id' => $membership['organization_id']]);
        $users = $statement->fetchAll();
        foreach ($users as &$managedUser) {
            $managedUser['is_dgc_delegate'] = (bool) $managedUser['is_dgc_delegate'];
        }
        unset($managedUser);
        respond(200, ['users' => $users]);
    }

    if ($action === 'user-management') {
        if (!$membership || $membership['role'] !== 'admin') {
            respond(403, ['error' => 'Only an IT Administrator can manage user access.']);
        }
        $data = request_data();
        $operation = $data['operation'] ?? '';
        $organizationId = $membership['organization_id'];
        $role = $data['role'] ?? '';
        if (in_array($operation, ['create', 'add-existing', 'update-role'], true)
            && !in_array($role, ['admin', 'accounts', 'hr', 'analytic_advisory', 'dgc', 'member'], true)) {
            respond(422, ['error' => 'Choose a supported user role.']);
        }

        if ($operation === 'set-delegate') {
            $targetUserId = $data['user_id'] ?? '';
            $makeDelegate = $data['is_dgc_delegate'] ?? null;
            if (!is_string($targetUserId) || !is_bool($makeDelegate)) {
                respond(422, ['error' => 'Invalid alternate approver selection.']);
            }
            $delegateRole = $pdo->prepare('
                select role, is_dgc_delegate from organization_members
                where organization_id = :organization_id and user_id = :user_id
            ');
            $delegateRole->execute(['organization_id' => $organizationId, 'user_id' => $targetUserId]);
            $targetMembership = $delegateRole->fetch();
            if (!$targetMembership) {
                respond(404, ['error' => 'That user is not a member of this workspace.']);
            }
            if ($makeDelegate && $targetMembership['role'] !== 'analytic_advisory') {
                respond(422, ['error' => 'The alternate approver must have the Analytic & Advisory role.']);
            }
            if (!$makeDelegate && !(bool) $targetMembership['is_dgc_delegate']) {
                respond(409, ['error' => 'That account is no longer the designated alternate approver. Reload the user list and try again.']);
            }
            $pdo->beginTransaction();
            $pdo->prepare('
                update organization_members
                set is_dgc_delegate = 0
                where organization_id = :organization_id
            ')->execute(['organization_id' => $organizationId]);
            $pdo->prepare('
                update organizations
                set dgc_delegation_active = 0
                where id = :organization_id
            ')->execute(['organization_id' => $organizationId]);
            if ($makeDelegate) {
                $pdo->prepare('
                    update organization_members
                    set is_dgc_delegate = 1
                    where organization_id = :organization_id and user_id = :user_id
                ')->execute(['organization_id' => $organizationId, 'user_id' => $targetUserId]);
            }
            if (!$makeDelegate) {
                $pdo->prepare('
                    update organizations
                    set dgc_delegation_active = 0
                    where id = :organization_id
                ')->execute(['organization_id' => $organizationId]);
            }
            $pdo->commit();
            respond(200, ['success' => true]);
        }

        if ($operation === 'create') {
            $emailInput = $data['email'] ?? null;
            if (!is_string($emailInput)) {
                respond(422, ['error' => 'Enter a valid email address.']);
            }
            $email = strtolower(trim($emailInput));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 320) {
                respond(422, ['error' => 'Enter a valid email address.']);
            }
            $existingUser = $pdo->prepare('select 1 from app_users where email = :email limit 1');
            $existingUser->execute(['email' => $email]);
            if ($existingUser->fetchColumn()) {
                respond(409, ['error' => 'An account already uses that email. Use Add an existing account instead.']);
            }
            $displayName = required_text($data, 'display_name', 120);
            $password = temporary_password();
            $userId = uuid();

            $pdo->beginTransaction();
            $insertUser = $pdo->prepare('
                insert into app_users (id, email, display_name, password_hash, must_change_password)
                values (:id, :email, :display_name, :password_hash, 1)
            ');
            $insertUser->execute([
                'id' => $userId,
                'email' => $email,
                'display_name' => $displayName,
                'password_hash' => password_hash($password, PASSWORD_DEFAULT),
            ]);
            $insertMember = $pdo->prepare('
                insert into organization_members (organization_id, user_id, role)
                values (:organization_id, :user_id, :role)
            ');
            $insertMember->execute([
                'organization_id' => $organizationId,
                'user_id' => $userId,
                'role' => $role,
            ]);
            $pdo->commit();
            respond(201, ['success' => true, 'temporary_password' => $password]);
        }

        if ($operation === 'add-existing') {
            $emailInput = $data['email'] ?? null;
            if (!is_string($emailInput)) {
                respond(422, ['error' => 'Enter the email address of the existing account.']);
            }
            $email = strtolower(trim($emailInput));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 320) {
                respond(422, ['error' => 'Enter a valid email address.']);
            }
            $findUser = $pdo->prepare('select id from app_users where email = :email limit 1');
            $findUser->execute(['email' => $email]);
            $targetUserId = $findUser->fetchColumn();
            if (!$targetUserId) {
                respond(404, ['error' => 'No account uses that email. Create a new login for this person instead.']);
            }

            $existingMemberships = $pdo->prepare('
                select organization_id
                from organization_members
                where user_id = :user_id
            ');
            $existingMemberships->execute(['user_id' => $targetUserId]);
            $assignedOrganizations = $existingMemberships->fetchAll(PDO::FETCH_COLUMN);
            if (in_array($organizationId, $assignedOrganizations, true)) {
                respond(409, ['error' => 'That user is already in this workspace. Change their role in the user list.']);
            }
            if (count($assignedOrganizations) > 1) {
                respond(409, ['error' => 'That account has multiple workspace memberships and cannot be moved automatically.']);
            }
            if (count($assignedOrganizations) === 1) {
                $personalOrganization = $pdo->prepare('
                    select id
                    from organizations
                    where id = :organization_id and created_by = :user_id
                ');
                $personalOrganization->execute([
                    'organization_id' => $assignedOrganizations[0],
                    'user_id' => $targetUserId,
                ]);
                if (!$personalOrganization->fetchColumn()) {
                    respond(409, ['error' => 'That account already belongs to another workspace and cannot be moved automatically.']);
                }
                $emptyWorkspace = $pdo->prepare('
                    select
                        (select count(*) from financial_accounts where organization_id = :accounts_org)
                        + (select count(*) from transactions where organization_id = :transactions_org)
                        + (select count(*) from budgets where organization_id = :budgets_org)
                        + (select count(*) from petty_cash_entries where organization_id = :petty_cash_org) = 0
                ');
                foreach (['accounts_org', 'transactions_org', 'budgets_org', 'petty_cash_org'] as $parameter) {
                    $emptyWorkspace->bindValue($parameter, $assignedOrganizations[0]);
                }
                $emptyWorkspace->execute();
                if (!(bool) $emptyWorkspace->fetchColumn()) {
                    respond(409, ['error' => 'That account’s personal workspace contains finance records and was not changed. Move or preserve those records before assigning this account.']);
                }
            }

            $pdo->beginTransaction();
            if (count($assignedOrganizations) === 1) {
                $removeEmptyWorkspace = $pdo->prepare('
                    delete from organization_members
                    where organization_id = :organization_id and user_id = :user_id
                ');
                $removeEmptyWorkspace->execute([
                    'organization_id' => $assignedOrganizations[0],
                    'user_id' => $targetUserId,
                ]);
            }
            $addMember = $pdo->prepare('
                insert into organization_members (organization_id, user_id, role)
                values (:organization_id, :user_id, :role)
            ');
            $addMember->execute([
                'organization_id' => $organizationId,
                'user_id' => $targetUserId,
                'role' => $role,
            ]);
            $pdo->commit();
            respond(200, ['success' => true]);
        }

        if ($operation === 'update-role' || $operation === 'reset-password' || $operation === 'remove') {
            $targetUserId = required_text($data, 'user_id', 36);
            $targetMembership = $pdo->prepare('
                select role
                from organization_members
                where organization_id = :organization_id and user_id = :user_id
            ');
            $targetMembership->execute([
                'organization_id' => $organizationId,
                'user_id' => $targetUserId,
            ]);
            $targetRole = $targetMembership->fetchColumn();
            if ($targetRole === false) {
                respond(404, ['error' => 'That user is not a member of this workspace.']);
            }

            if ($operation === 'update-role') {
                $pdo->beginTransaction();
                $lockOrganization = $pdo->prepare('select id from organizations where id = :organization_id for update');
                $lockOrganization->execute(['organization_id' => $organizationId]);
                $lockedMembership = $pdo->prepare('
                    select role from organization_members
                    where organization_id = :organization_id and user_id = :user_id
                ');
                $lockedMembership->execute([
                    'organization_id' => $organizationId,
                    'user_id' => $targetUserId,
                ]);
                $targetRole = $lockedMembership->fetchColumn();
                if ($targetRole === false) {
                    $pdo->rollBack();
                    respond(404, ['error' => 'That user is not a member of this workspace.']);
                }
                if ($targetUserId === $user['id'] && $role !== 'admin') {
                    $pdo->rollBack();
                    respond(422, ['error' => 'You cannot remove your own administrator access.']);
                }
                if ($targetRole === 'admin' && $role !== 'admin') {
                    $adminCount = $pdo->prepare('
                        select count(*) from organization_members
                        where organization_id = :organization_id and role = \'admin\'
                    ');
                    $adminCount->execute(['organization_id' => $organizationId]);
                    if ((int) $adminCount->fetchColumn() <= 1) {
                        $pdo->rollBack();
                        respond(422, ['error' => 'The workspace must keep at least one administrator.']);
                    }
                }
                if ($role !== 'analytic_advisory') {
                    $pdo->prepare('
                        update organizations
                        set dgc_delegation_active = 0
                        where id = :organization_id
                          and exists (
                              select 1 from organization_members
                              where organization_id = :member_organization_id
                                and user_id = :member_user_id and is_dgc_delegate = 1
                          )
                    ')->execute([
                        'organization_id' => $organizationId,
                        'member_organization_id' => $organizationId,
                        'member_user_id' => $targetUserId,
                    ]);
                }
                $updateRole = $pdo->prepare('
                    update organization_members
                    set role = :role,
                        is_dgc_delegate = if(:is_aa = 1, is_dgc_delegate, 0)
                    where organization_id = :organization_id and user_id = :user_id
                ');
                $updateRole->execute([
                    'role' => $role,
                    'is_aa' => $role === 'analytic_advisory' ? 1 : 0,
                    'organization_id' => $organizationId,
                    'user_id' => $targetUserId,
                ]);
                $pdo->commit();
                respond(200, ['success' => true]);
            }

            if ($operation === 'reset-password') {
                if ($targetUserId === $user['id']) {
                    respond(422, ['error' => 'You cannot reset your own password here. Ask another workspace administrator for help.']);
                }
                $password = temporary_password();
                $resetPassword = $pdo->prepare('
                    update app_users
                    set password_hash = :password_hash, must_change_password = 1
                    where id = :user_id
                ');
                $resetPassword->execute([
                    'password_hash' => password_hash($password, PASSWORD_DEFAULT),
                    'user_id' => $targetUserId,
                ]);
                respond(200, ['success' => true, 'temporary_password' => $password]);
            }

            if ($targetUserId === $user['id']) {
                respond(422, ['error' => 'You cannot remove your own administrator access.']);
            }
            $pdo->beginTransaction();
            $lockOrganization = $pdo->prepare('select id from organizations where id = :organization_id for update');
            $lockOrganization->execute(['organization_id' => $organizationId]);
            $lockedMembership = $pdo->prepare('
                select role from organization_members
                where organization_id = :organization_id and user_id = :user_id
            ');
            $lockedMembership->execute([
                'organization_id' => $organizationId,
                'user_id' => $targetUserId,
            ]);
            $targetRole = $lockedMembership->fetchColumn();
            if ($targetRole === false) {
                $pdo->rollBack();
                respond(404, ['error' => 'That user is not a member of this workspace.']);
            }
            if ($targetRole === 'admin') {
                $adminCount = $pdo->prepare('
                    select count(*) from organization_members
                    where organization_id = :organization_id and role = \'admin\'
                ');
                $adminCount->execute(['organization_id' => $organizationId]);
                if ((int) $adminCount->fetchColumn() <= 1) {
                    $pdo->rollBack();
                    respond(422, ['error' => 'The workspace must keep at least one administrator.']);
                }
            }
            $removeMember = $pdo->prepare('
                update organizations
                set dgc_delegation_active = 0
                where id = :organization_id
                  and exists (
                      select 1 from organization_members
                      where organization_id = :member_organization_id
                        and user_id = :member_user_id and is_dgc_delegate = 1
                  )
            ');
            $removeMember->execute([
                'organization_id' => $organizationId,
                'member_organization_id' => $organizationId,
                'member_user_id' => $targetUserId,
            ]);
            $removeMember = $pdo->prepare('
                delete from organization_members
                where organization_id = :organization_id and user_id = :user_id
            ');
            $removeMember->execute([
                'organization_id' => $organizationId,
                'user_id' => $targetUserId,
            ]);
            $pdo->commit();
            respond(200, ['success' => true]);
        }

        respond(422, ['error' => 'Unsupported user-management operation.']);
    }

    if ($action === 'allocation-management') {
        if (!$membership || $membership['role'] !== 'accounts') {
            respond(403, ['error' => 'Only Accounts can upload or update department allocations.']);
        }
        $data = request_data();
        $department = $data['department'] ?? '';
        if (!in_array($department, ['hr', 'analytic_advisory'], true)) {
            respond(422, ['error' => 'Choose HR or Analytic & Advisory for this allocation.']);
        }
        $periodStart = valid_date($data, 'period_start');
        $periodEnd = valid_date($data, 'period_end');
        if ($periodEnd < $periodStart) {
            respond(422, ['error' => 'The allocation end date must be on or after its start date.']);
        }
        if (substr($periodStart, 0, 7) !== substr($periodEnd, 0, 7)) {
            respond(422, ['error' => 'A monthly code allocation must have a start and end date in the same month.']);
        }
        $codeBudgetLines = $data['code_budgets'] ?? null;
        if (!is_array($codeBudgetLines) || count($codeBudgetLines) < 1 || count($codeBudgetLines) > 100) {
            respond(422, ['error' => 'Add between one and 100 account-code amounts to this allocation.']);
        }
        $monthlyCodeAmounts = [];
        $amountCents = 0;
        foreach ($codeBudgetLines as $line) {
            if (!is_array($line)) {
                respond(422, ['error' => 'Each monthly code amount must be an account-code line.']);
            }
            $coaCode = preg_replace('/\s+/', ' ', required_text($line, 'coa_code', 32));
            if (!preg_match('/^[0-9 ]+$/', $coaCode) || array_key_exists($coaCode, $monthlyCodeAmounts)) {
                respond(422, ['error' => 'Choose a unique, valid Chart of Accounts code for each line.']);
            }
            $coaName = required_text($line, 'coa_name', 255);
            $lineAmount = valid_amount($line, 'amount', true);
            $lineCents = amount_to_cents($lineAmount);
            $amountCents += $lineCents;
            if ($amountCents > 99999999999999) {
                respond(422, ['error' => 'The monthly allocation total exceeds the supported amount.']);
            }
            $monthlyCodeAmounts[$coaCode] = [
                'coa_name' => $coaName,
                'monthly_amount' => $lineAmount,
            ];
        }
        $amount = amount_from_cents($amountCents);
        if ($amountCents <= 0) {
            respond(422, ['error' => 'Enter a positive amount for at least one account-code line.']);
        }
        $monthStart = substr($periodStart, 0, 7) . '-01';
        $organizationId = $membership['organization_id'];
        $pdo->beginTransaction();
        $pdo->prepare('select id from organizations where id = :organization_id for update')
            ->execute(['organization_id' => $organizationId]);
        $monthlyCommittedQuery = $pdo->prepare('
            select coa_code, sum(amount) as committed_amount
            from purchase_requests
            where organization_id = :organization_id
              and allocation_department = :department
              and report_month = :month_start
              and status <> \'rejected\'
            group by coa_code
        ');
        $monthlyCommittedQuery->execute([
            'organization_id' => $organizationId,
            'department' => $department,
            'month_start' => $monthStart,
        ]);
        foreach ($monthlyCommittedQuery->fetchAll() as $committedLine) {
            $budgetCents = amount_to_cents($monthlyCodeAmounts[$committedLine['coa_code']]['monthly_amount'] ?? '0');
            if ($budgetCents < amount_to_cents((string) $committedLine['committed_amount'])) {
                $pdo->rollBack();
                respond(422, ['error' => 'A code allocation cannot be reduced below requests already submitted for that month.']);
            }
        }
        $existing = $pdo->prepare('
            select id from department_allocations
            where organization_id = :organization_id and department = :department
              and period_start = :period_start and period_end = :period_end
            for update
        ');
        $existing->execute([
            'organization_id' => $organizationId,
            'department' => $department,
            'period_start' => $periodStart,
            'period_end' => $periodEnd,
        ]);
        $allocationId = $existing->fetchColumn();
        $overlap = $pdo->prepare('
            select id from department_allocations
            where organization_id = :organization_id
              and department = :department
              and period_start <= :period_end
              and period_end >= :period_start
              and id <> :allocation_id
            limit 1
        ');
        $overlap->execute([
            'organization_id' => $organizationId,
            'department' => $department,
            'period_start' => $periodStart,
            'period_end' => $periodEnd,
            'allocation_id' => $allocationId ?: '',
        ]);
        if ($overlap->fetchColumn()) {
            $pdo->rollBack();
            respond(409, ['error' => 'This period overlaps another allocation for the same department. Update the existing period instead.']);
        }
        if ($allocationId) {
            $reserved = $pdo->prepare('
                select coalesce(sum(amount), 0)
                from purchase_requests
                where allocation_id = :allocation_id
                  and status in (\'hr_review\', \'accounts_review\', \'dgc_approval\', \'approved\', \'paid\')
            ');
            $reserved->execute(['allocation_id' => $allocationId]);
            if ((float) $amount < (float) $reserved->fetchColumn()) {
                $pdo->rollBack();
                respond(422, ['error' => 'The allocation cannot be reduced below requests already awaiting approval or approved.']);
            }
            $update = $pdo->prepare('
                update department_allocations
                set allocated_amount = :amount
                where id = :id and organization_id = :organization_id
            ');
            $update->execute([
                'amount' => $amount,
                'id' => $allocationId,
                'organization_id' => $organizationId,
            ]);
        } else {
            $allocationId = uuid();
            $insert = $pdo->prepare('
                insert into department_allocations
                    (id, organization_id, department, period_start, period_end, allocated_amount, created_by)
                values
                    (:id, :organization_id, :department, :period_start, :period_end, :amount, :created_by)
            ');
            $insert->execute([
                'id' => $allocationId,
                'organization_id' => $organizationId,
                'department' => $department,
                'period_start' => $periodStart,
                'period_end' => $periodEnd,
                'amount' => $amount,
                'created_by' => $user['id'],
            ]);
        }
        $codePlaceholders = [];
        $codeParameters = [
            'organization_id' => $organizationId,
            'department' => $department,
            'month_start' => $monthStart,
            'updated_by' => $user['id'],
        ];
        foreach (array_keys($monthlyCodeAmounts) as $index => $coaCode) {
            $placeholder = 'coa_code_' . $index;
            $codePlaceholders[] = ':' . $placeholder;
            $codeParameters[$placeholder] = $coaCode;
        }
        $zeroUnsubmittedCodes = $pdo->prepare('
            update department_monthly_code_budgets
            set monthly_amount = 0, updated_by = :updated_by
            where organization_id = :organization_id
              and department = :department
              and month_start = :month_start
              and coa_code not in (' . implode(', ', $codePlaceholders) . ')
        ');
        $zeroUnsubmittedCodes->execute($codeParameters);
        $saveCodeBudget = $pdo->prepare('
            insert into department_monthly_code_budgets
                (organization_id, department, month_start, coa_code, coa_name, monthly_amount, updated_by)
            values
                (:organization_id, :department, :month_start, :coa_code, :coa_name, :monthly_amount, :updated_by)
            on duplicate key update
                coa_name = values(coa_name),
                monthly_amount = values(monthly_amount),
                updated_by = values(updated_by)
        ');
        foreach ($monthlyCodeAmounts as $coaCode => $line) {
            $saveCodeBudget->execute([
                'organization_id' => $organizationId,
                'department' => $department,
                'month_start' => $monthStart,
                'coa_code' => $coaCode,
                'coa_name' => $line['coa_name'],
                'monthly_amount' => $line['monthly_amount'],
                'updated_by' => $user['id'],
            ]);
        }
        $pdo->commit();
        respond(200, ['success' => true, 'id' => $allocationId]);
    }

    if ($action === 'code-budget-management') {
        if (!$membership || $membership['role'] !== 'accounts') {
            respond(403, ['error' => 'Only Accounts can update annual account-code budgets.']);
        }
        $data = request_data();
        $department = $data['department'] ?? '';
        if (!in_array($department, ['hr', 'analytic_advisory'], true)) {
            respond(422, ['error' => 'Choose HR or Analytic & Advisory for this code budget.']);
        }
        $yearInput = $data['financial_year_start'] ?? null;
        if ((!is_string($yearInput) && !is_int($yearInput))
            || !preg_match('/^\d{4}$/', (string) $yearInput)
            || (int) $yearInput < 2000
            || (int) $yearInput > 9999) {
            respond(422, ['error' => 'Choose a valid financial-year start year.']);
        }
        $coaCode = required_text($data, 'coa_code', 32);
        if (!preg_match('/^[0-9 ]+$/', $coaCode)) {
            respond(422, ['error' => 'Choose a valid Chart of Accounts code.']);
        }
        $coaCode = preg_replace('/\s+/', ' ', trim($coaCode));
        $coaName = required_text($data, 'coa_name', 255);
        $annualAmount = valid_amount($data, 'annual_amount', true);
        $statement = $pdo->prepare('
            insert into department_code_budgets
                (organization_id, department, financial_year_start, coa_code, coa_name, annual_amount, updated_by)
            values
                (:organization_id, :department, :financial_year_start, :coa_code, :coa_name, :annual_amount, :updated_by)
            on duplicate key update
                coa_name = values(coa_name),
                annual_amount = values(annual_amount),
                updated_by = values(updated_by)
        ');
        $statement->execute([
            'organization_id' => $membership['organization_id'],
            'department' => $department,
            'financial_year_start' => (int) $yearInput,
            'coa_code' => $coaCode,
            'coa_name' => $coaName,
            'annual_amount' => $annualAmount,
            'updated_by' => $user['id'],
        ]);
        respond(200, ['success' => true]);
    }

    if ($action === 'approval-delegation') {
        if (!$membership || $membership['role'] !== 'dgc') {
            respond(403, ['error' => 'Only DGC leadership can activate or deactivate the alternate approver.']);
        }
        $data = request_data();
        $active = $data['active'] ?? null;
        if (!is_bool($active)) {
            respond(422, ['error' => 'Choose whether alternate approval should be active.']);
        }
        $organizationId = $membership['organization_id'];
        $pdo->beginTransaction();
        if ($active) {
            $delegate = $pdo->prepare('
                select user_id from organization_members
                where organization_id = :organization_id
                  and role = \'analytic_advisory\' and is_dgc_delegate = 1
                limit 1 for update
            ');
            $delegate->execute(['organization_id' => $organizationId]);
            if (!$delegate->fetchColumn()) {
                $pdo->rollBack();
                respond(422, ['error' => 'An Analytic & Advisory alternate must be assigned in User management first.']);
            }
        }
        $updateDelegation = $pdo->prepare('
            update organizations
            set dgc_delegation_active = :active
            where id = :organization_id
        ');
        $updateDelegation->execute([
            'active' => $active ? 1 : 0,
            'organization_id' => $organizationId,
        ]);
        $pdo->commit();
        respond(200, ['success' => true, 'active' => $active]);
    }

    if ($action === 'request-actions') {
        $data = request_data();
        $operation = $data['operation'] ?? '';
        if (!$membership) {
            respond(403, ['error' => 'This account is not assigned to a finance organization.']);
        }
        if ($membership['role'] === 'member' && !in_array($operation, ['submit', 'submit-batch'], true)) {
            respond(403, ['error' => 'View-only members can submit requests but cannot review them.']);
        }
        $organizationId = $membership['organization_id'];
        $role = $membership['role'];

        if (in_array($operation, ['submit', 'submit-batch'], true)) {
            $isBatch = $operation === 'submit-batch';
            $requestItems = $isBatch ? ($data['requests'] ?? null) : [$data];
            if (!is_array($requestItems) || count($requestItems) < 1 || count($requestItems) > 100) {
                respond(422, ['error' => 'Submit between 1 and 100 account-code lines at a time.']);
            }
            $department = $data['allocation_department'] ?? '';
            if (in_array($role, ['admin', 'accounts', 'hr'], true)) {
                $department = 'hr';
            } elseif (in_array($role, ['analytic_advisory', 'dgc'], true)) {
                $department = 'analytic_advisory';
            } elseif ($role !== 'member'
                || !in_array($department, ['hr', 'analytic_advisory'], true)) {
                respond(422, ['error' => 'Choose the department allocation for this request.']);
            }
            $isEarly = $data['is_early_request'] ?? false;
            if (!is_bool($isEarly)) {
                respond(422, ['error' => 'Invalid early-request selection.']);
            }
            $requestedFor = valid_date($data, 'requested_for');
            $reportMonth = valid_month($data, 'report_month');
            $preparedRequests = [];
            $seenCodes = [];
            $lineNumber = 0;
            foreach ($requestItems as $requestItem) {
                $lineNumber++;
                if (!is_array($requestItem)) {
                    respond(422, ['error' => 'Invalid account-code line ' . $lineNumber . '.']);
                }
                $itemName = required_text($requestItem, 'item_name', 255);
                $purpose = required_text($requestItem, 'purpose', 1000);
                $weekAmounts = [];
                $totalCents = 0;
                for ($week = 1; $week <= 5; $week++) {
                    $field = 'week_' . $week . '_amount';
                    $value = $requestItem[$field] ?? '0';
                    if ($value === '') {
                        $value = '0';
                    }
                    $weekAmounts[$field] = valid_amount([$field => $value], $field, true);
                    $totalCents += (int) round((float) $weekAmounts[$field] * 100);
                }
                $amount = valid_amount(['amount' => number_format($totalCents / 100, 2, '.', '')], 'amount', false);
                $coaCode = required_text($requestItem, 'coa_code', 32);
                $coaName = required_text($requestItem, 'coa_name', 255);
                if (!preg_match('/^[0-9 ]+$/', $coaCode)) {
                    respond(422, ['error' => 'Select a code from the Chart of Accounts suggestions.']);
                }
                $normalizedCode = preg_replace('/\s+/', ' ', trim($coaCode));
                if (isset($seenCodes[$normalizedCode])) {
                    respond(422, ['error' => 'Each account code can appear only once in a request batch.']);
                }
                $seenCodes[$normalizedCode] = true;
                $preparedRequests[] = [
                    'item_name' => $itemName,
                    'purpose' => $purpose,
                    'amount' => $amount,
                    'week_amounts' => $weekAmounts,
                    'coa_code' => $coaCode,
                    'coa_name' => $coaName,
                ];
            }

            $pdo->beginTransaction();
            $pdo->prepare('select id from organizations where id = :organization_id for update')
                ->execute(['organization_id' => $organizationId]);
            $allocationQuery = $pdo->prepare('
                select id from department_allocations
                where organization_id = :organization_id and department = :department
                  and period_start <= :period_start and period_end >= :period_end
                limit 1 for update
            ');
            $allocationQuery->execute([
                'organization_id' => $organizationId,
                'department' => $department,
                'period_start' => $requestedFor,
                'period_end' => $requestedFor,
            ]);
            $allocationId = $allocationQuery->fetchColumn() ?: null;
            if (!$isEarly && !$allocationId) {
                $pdo->rollBack();
                respond(409, ['error' => 'Accounts has not uploaded an allocation for the selected date. Submit this as an early funding request or select an allocated period.']);
            }
            $initialStatus = $isEarly
                ? 'early_accounts_review'
                : (in_array($role, ['admin', 'accounts'], true) ? 'hr_review' : 'accounts_review');
            $insertRequest = $pdo->prepare('
                insert into purchase_requests
                    (id, organization_id, allocation_id, requested_by, requester_role,
                     allocation_department, requested_for, report_month, item_name, purpose, amount,
                     week_1_amount, week_2_amount, week_3_amount, week_4_amount, week_5_amount,
                     coa_code, coa_name, is_early_request, status)
                values
                    (:id, :organization_id, :allocation_id, :requested_by, :requester_role,
                     :allocation_department, :requested_for, :report_month, :item_name, :purpose, :amount,
                     :week_1_amount, :week_2_amount, :week_3_amount, :week_4_amount, :week_5_amount,
                     :coa_code, :coa_name, :is_early_request, :status)
            ');
            $event = $pdo->prepare('
                insert into purchase_request_events (id, organization_id, request_id, user_id, event_type, note)
                values (:id, :organization_id, :request_id, :user_id, \'submitted\', :note)
            ');
            $requestIds = [];
            foreach ($preparedRequests as $requestItem) {
                $requestId = uuid();
                $insertRequest->execute([
                    'id' => $requestId,
                    'organization_id' => $organizationId,
                    'allocation_id' => $allocationId,
                    'requested_by' => $user['id'],
                    'requester_role' => $role,
                    'allocation_department' => $department,
                    'requested_for' => $requestedFor,
                    'report_month' => $reportMonth,
                    'item_name' => $requestItem['item_name'],
                    'purpose' => $requestItem['purpose'],
                    'amount' => $requestItem['amount'],
                    'week_1_amount' => $requestItem['week_amounts']['week_1_amount'],
                    'week_2_amount' => $requestItem['week_amounts']['week_2_amount'],
                    'week_3_amount' => $requestItem['week_amounts']['week_3_amount'],
                    'week_4_amount' => $requestItem['week_amounts']['week_4_amount'],
                    'week_5_amount' => $requestItem['week_amounts']['week_5_amount'],
                    'coa_code' => $requestItem['coa_code'],
                    'coa_name' => $requestItem['coa_name'],
                    'is_early_request' => $isEarly ? 1 : 0,
                    'status' => $initialStatus,
                ]);
                $event->execute([
                    'id' => uuid(),
                    'organization_id' => $organizationId,
                    'request_id' => $requestId,
                    'user_id' => $user['id'],
                    'note' => $isBatch
                        ? 'Submitted in a ' . count($preparedRequests) . '-code request batch.'
                        : ($isEarly ? 'Submitted for an early funding assessment.' : 'Purchase request submitted.'),
                ]);
                $requestIds[] = $requestId;
            }
            $pdo->commit();
            if (!$isBatch) {
                respond(201, ['success' => true, 'id' => $requestIds[0]]);
            }
            respond(201, ['success' => true, 'ids' => $requestIds, 'count' => count($requestIds)]);
        }

        $requestId = $data['request_id'] ?? '';
        if (!is_string($requestId) || $requestId === '') {
            respond(422, ['error' => 'Invalid purchase request.']);
        }
        $decision = $data['decision'] ?? '';
        $note = '';
        if (isset($data['note'])) {
            if (!is_string($data['note']) || mb_strlen(trim($data['note'])) > 1000) {
                respond(422, ['error' => 'Review note is too long.']);
            }
            $note = trim($data['note']);
        }
        $pdo->beginTransaction();
        $pdo->prepare('select id from organizations where id = :organization_id for update')
            ->execute(['organization_id' => $organizationId]);
        $findRequest = $pdo->prepare('
            select * from purchase_requests
            where id = :request_id and organization_id = :organization_id
            for update
        ');
        $findRequest->execute(['request_id' => $requestId, 'organization_id' => $organizationId]);
        $request = $findRequest->fetch();
        if (!$request) {
            $pdo->rollBack();
            respond(404, ['error' => 'That purchase request was not found.']);
        }
        if ($request['requested_by'] === $user['id'] && $operation !== 'accounts-payment') {
            $pdo->rollBack();
            respond(403, ['error' => 'You cannot review your own purchase request.']);
        }

        $newStatus = '';
        $eventType = '';
        if ($operation === 'hr-review') {
            if ($role !== 'hr' || $request['status'] !== 'hr_review' || !in_array($decision, ['approve', 'reject'], true)) {
                $pdo->rollBack();
                respond(403, ['error' => 'This request is not awaiting your HR review.']);
            }
            if ($decision === 'reject' && $note === '') {
                $pdo->rollBack();
                respond(422, ['error' => 'Add a reason before rejecting a request.']);
            }
            $newStatus = $decision === 'approve' ? 'accounts_review' : 'rejected';
            $eventType = $decision === 'approve' ? 'hr_reviewed' : 'rejected';
        } elseif ($operation === 'accounts-funding') {
            if ($role !== 'accounts'
                || !in_array($request['status'], ['early_accounts_review', 'needs_funding'], true)
                || !in_array($decision, ['funds_available', 'needs_funding'], true)) {
                $pdo->rollBack();
                respond(403, ['error' => 'This request is not awaiting an Accounts funding assessment.']);
            }
            if ($decision === 'needs_funding') {
                if ($note === '') {
                    $pdo->rollBack();
                    respond(422, ['error' => 'Add a note describing the additional funding needed.']);
                }
                $newStatus = 'needs_funding';
                $eventType = 'funding_needed';
            } else {
                $findAllocation = $pdo->prepare('
                    select id, allocated_amount from department_allocations
                    where organization_id = :organization_id
                      and department = :department
                      and period_start <= :period_start and period_end >= :period_end
                    limit 1 for update
                ');
                $findAllocation->execute([
                    'organization_id' => $organizationId,
                    'department' => $request['allocation_department'],
                    'period_start' => $request['requested_for'],
                    'period_end' => $request['requested_for'],
                ]);
                $allocation = $findAllocation->fetch();
                if (!$allocation) {
                    $pdo->rollBack();
                    respond(409, ['error' => 'No allocation exists for this request period. Keep it marked as needing funding until Accounts uploads one.']);
                }
                $reserved = $pdo->prepare('
                    select coalesce(sum(amount), 0)
                    from purchase_requests
                    where allocation_id = :allocation_id
                      and status in (\'hr_review\', \'accounts_review\', \'dgc_approval\', \'approved\', \'paid\')
                ');
                $reserved->execute(['allocation_id' => $allocation['id']]);
                if ((float) $allocation['allocated_amount'] - (float) $reserved->fetchColumn() < (float) $request['amount']) {
                    $pdo->rollBack();
                    respond(409, ['error' => 'Available funds are not sufficient for this request. Mark it as needing funding and add a note.']);
                }
                $newStatus = in_array($request['requester_role'], ['admin', 'accounts'], true)
                    ? 'hr_review'
                    : 'accounts_review';
                $eventType = 'funding_confirmed';
                $request['allocation_id'] = $allocation['id'];
            }
        } elseif ($operation === 'accounts-review') {
            if ($role !== 'accounts' || $request['status'] !== 'accounts_review' || !in_array($decision, ['approve', 'reject', 'needs_funding'], true)) {
                $pdo->rollBack();
                respond(403, ['error' => 'This request is not awaiting Accounts review.']);
            }
            if ($decision !== 'approve' && $note === '') {
                $pdo->rollBack();
                respond(422, ['error' => 'Add a note before rejecting the request or marking it as needing funding.']);
            }
            if ($decision === 'approve') {
                $available = $pdo->prepare('
                    select allocation.allocated_amount - coalesce(sum(other_request.amount), 0) as available_amount
                    from department_allocations allocation
                    left join purchase_requests other_request
                      on other_request.allocation_id = allocation.id
                     and other_request.id <> :request_id
                     and other_request.status in (\'hr_review\', \'accounts_review\', \'dgc_approval\', \'approved\', \'paid\')
                    where allocation.id = :allocation_id and allocation.organization_id = :organization_id
                    group by allocation.id
                ');
                $available->execute([
                    'request_id' => $requestId,
                    'allocation_id' => $request['allocation_id'],
                    'organization_id' => $organizationId,
                ]);
                $availableAmount = $available->fetchColumn();
                if ($availableAmount === false || (float) $availableAmount < (float) $request['amount']) {
                    $pdo->rollBack();
                    respond(409, ['error' => 'This request exceeds the available allocation. Add a note and mark it as needing funding before sending it for approval.']);
                }
                $newStatus = 'dgc_approval';
                $eventType = 'accounts_approved_code_confirmed';
            } elseif ($decision === 'needs_funding') {
                $newStatus = 'needs_funding';
                $eventType = 'funding_needed';
            } else {
                $newStatus = 'rejected';
                $eventType = 'rejected';
            }
        } elseif ($operation === 'dgc-review') {
            if ($request['status'] !== 'dgc_approval' || !in_array($decision, ['approve', 'reject'], true)) {
                $pdo->rollBack();
                respond(403, ['error' => 'This request is not awaiting DGC approval.']);
            }
            $delegationQuery = $pdo->prepare('
                select organizations.dgc_delegation_active,
                       organization_members.is_dgc_delegate
                from organizations
                left join organization_members
                  on organization_members.organization_id = organizations.id
                 and organization_members.user_id = :user_id
                where organizations.id = :organization_id
            ');
            $delegationQuery->execute(['user_id' => $user['id'], 'organization_id' => $organizationId]);
            $delegation = $delegationQuery->fetch();
            $isDelegate = $delegation
                && (bool) $delegation['dgc_delegation_active']
                && (bool) $delegation['is_dgc_delegate'];
            $isDgc = $role === 'dgc';
            if ($request['requester_role'] === 'dgc') {
                if (!$isDelegate) {
                    $pdo->rollBack();
                    respond(403, ['error' => 'A DGC leadership request must be approved by the designated alternate while delegation is active.']);
                }
            } elseif (!$isDgc && !$isDelegate) {
                $pdo->rollBack();
                respond(403, ['error' => 'Only DGC leadership or the active designated alternate can review this request.']);
            }
            if ($decision === 'reject' && $note === '') {
                $pdo->rollBack();
                respond(422, ['error' => 'Add a reason before rejecting a request.']);
            }
            $newStatus = $decision === 'approve' ? 'approved' : 'rejected';
            $eventType = $decision === 'approve' ? 'dgc_approved' : 'rejected';
        } elseif ($operation === 'accounts-payment') {
            if ($role !== 'accounts' || $request['status'] !== 'approved') {
                $pdo->rollBack();
                respond(403, ['error' => 'Only Accounts can record payment after DGC approval.']);
            }
            $paymentReference = required_text($data, 'payment_reference', 255);
            $newStatus = 'paid';
            $eventType = 'payment_recorded';
            $note = 'Payment reference: ' . $paymentReference;
            $request['payment_reference'] = $paymentReference;
        } else {
            $pdo->rollBack();
            respond(422, ['error' => 'Unsupported purchase-request operation.']);
        }

        if ($operation === 'accounts-payment') {
            $updateRequest = $pdo->prepare('
                update purchase_requests
                set status = :status, paid_at = current_timestamp,
                    payment_reference = :payment_reference
                where id = :request_id and organization_id = :organization_id
            ');
            $updateRequest->execute([
                'status' => $newStatus,
                'payment_reference' => $request['payment_reference'],
                'request_id' => $requestId,
                'organization_id' => $organizationId,
            ]);
        } else {
            $updateRequest = $pdo->prepare('
                update purchase_requests
                set status = :status, allocation_id = :allocation_id,
                    code_confirmed = if(:code_confirmed = 1, 1, code_confirmed)
                where id = :request_id and organization_id = :organization_id
            ');
            $updateRequest->execute([
                'status' => $newStatus,
                'allocation_id' => $request['allocation_id'],
                'code_confirmed' => $operation === 'accounts-review' && $decision === 'approve' ? 1 : 0,
                'request_id' => $requestId,
                'organization_id' => $organizationId,
            ]);
        }
        $event = $pdo->prepare('
            insert into purchase_request_events (id, organization_id, request_id, user_id, event_type, note)
            values (:id, :organization_id, :request_id, :user_id, :event_type, :note)
        ');
        $event->execute([
            'id' => uuid(),
            'organization_id' => $organizationId,
            'request_id' => $requestId,
            'user_id' => $user['id'],
            'event_type' => $eventType,
            'note' => $note,
        ]);
        $pdo->commit();
        respond(200, ['success' => true, 'status' => $newStatus]);
    }

    if (!$membership) {
        respond(403, ['error' => 'This account is not assigned to a finance organization.']);
    }
    if (!in_array($membership['role'], ['admin', 'accounts'], true)) {
        respond(403, ['error' => 'This account has view-only access to finance records.']);
    }
    $data = request_data();
    $type = $data['type'] ?? '';
    $record = $data['record'] ?? null;
    if (!is_array($record)) {
        respond(422, ['error' => 'Invalid record.']);
    }
    $id = uuid();
    $organizationId = $membership['organization_id'];

    if ($type === 'petty-cash') {
        if ($membership['role'] !== 'accounts') {
            respond(403, ['error' => 'Only Accounts can record petty-cash activity.']);
        }
        $entryType = $record['entry_type'] ?? '';
        if (!in_array($entryType, ['replenishment', 'expense'], true)) {
            respond(422, ['error' => 'Invalid petty-cash entry type.']);
        }
        $amount = valid_amount($record, 'amount', false);
        $transactionDate = valid_date($record, 'transaction_date');
        $description = required_text($record, 'description', 500);
        $pdo->beginTransaction();
        $lockOrganization = $pdo->prepare('select id from organizations where id = :organization_id for update');
        $lockOrganization->execute(['organization_id' => $organizationId]);
        if ($entryType === 'expense') {
            $balanceCheck = $pdo->prepare('
                select cast(:amount as decimal(14, 2)) <=
                    coalesce(sum(case when entry_type = \'replenishment\' then amount else -amount end), 0)
                    as has_sufficient_balance
                from petty_cash_entries
                where organization_id = :organization_id
            ');
            $balanceCheck->execute(['amount' => $amount, 'organization_id' => $organizationId]);
            if (!(bool) $balanceCheck->fetchColumn()) {
                $pdo->rollBack();
                respond(422, ['error' => 'This expense exceeds the available petty-cash balance.']);
            }
        }
        $statement = $pdo->prepare('
            insert into petty_cash_entries
                (id, organization_id, entry_type, description, amount, transaction_date, created_by)
            values
                (:id, :organization_id, :entry_type, :description, :amount, :transaction_date, :created_by)
        ');
        $statement->execute([
            'id' => $id,
            'organization_id' => $organizationId,
            'entry_type' => $entryType,
            'description' => $description,
            'amount' => $amount,
            'transaction_date' => $transactionDate,
            'created_by' => $user['id'],
        ]);
        $pdo->commit();
    } elseif ($type === 'account') {
        $accountType = $record['account_type'] ?? '';
        if (!in_array($accountType, ['checking', 'savings', 'cash', 'other'], true)) {
            respond(422, ['error' => 'Invalid account type.']);
        }
        $institution = $record['institution'] ?? '';
        if (!is_string($institution)) {
            respond(422, ['error' => 'Invalid institution.']);
        }
        $statement = $pdo->prepare('
            insert into financial_accounts
                (id, organization_id, name, institution, account_type, currency, opening_balance, created_by)
            values
                (:id, :organization_id, :name, :institution, :account_type, :currency, :opening_balance, :created_by)
        ');
        $statement->execute([
            'id' => $id,
            'organization_id' => $organizationId,
            'name' => required_text($record, 'name', 255),
            'institution' => trim($institution) === '' ? null : mb_substr(trim($institution), 0, 255),
            'account_type' => $accountType,
            'currency' => 'JMD',
            'opening_balance' => valid_amount($record, 'opening_balance', true),
            'created_by' => $user['id'],
        ]);
    } elseif ($type === 'transaction') {
        $entryType = $record['entry_type'] ?? '';
        $status = $record['status'] ?? '';
        if (!in_array($entryType, ['income', 'expense'], true) || !in_array($status, ['pending', 'completed'], true)) {
            respond(422, ['error' => 'Invalid transaction type or status.']);
        }
        $accountId = $record['account_id'] ?? '';
        if (!is_string($accountId)) {
            respond(422, ['error' => 'Invalid account.']);
        }
        $statement = $pdo->prepare('
            insert into transactions
                (id, organization_id, account_id, entry_type, description, category, amount, transaction_date, status, created_by)
            values
                (:id, :organization_id, :account_id, :entry_type, :description, :category, :amount, :transaction_date, :status, :created_by)
        ');
        $statement->execute([
            'id' => $id,
            'organization_id' => $organizationId,
            'account_id' => $accountId,
            'entry_type' => $entryType,
            'description' => required_text($record, 'description', 500),
            'category' => required_text($record, 'category', 255),
            'amount' => valid_amount($record, 'amount', false),
            'transaction_date' => valid_date($record, 'transaction_date'),
            'status' => $status,
            'created_by' => $user['id'],
        ]);
    } elseif ($type === 'budget') {
        $periodStart = valid_date($record, 'period_start');
        $periodEnd = valid_date($record, 'period_end');
        if ($periodEnd < $periodStart) {
            respond(422, ['error' => 'Budget end date must be on or after its start date.']);
        }
        $statement = $pdo->prepare('
            insert into budgets
                (id, organization_id, category, period_start, period_end, allocated_amount, created_by)
            values
                (:id, :organization_id, :category, :period_start, :period_end, :allocated_amount, :created_by)
        ');
        $statement->execute([
            'id' => $id,
            'organization_id' => $organizationId,
            'category' => required_text($record, 'category', 255),
            'period_start' => $periodStart,
            'period_end' => $periodEnd,
            'allocated_amount' => valid_amount($record, 'allocated_amount', true),
            'created_by' => $user['id'],
        ]);
    } else {
        respond(422, ['error' => 'Unsupported record type.']);
    }

    respond(201, ['success' => true, 'id' => $id]);
} catch (PDOException $error) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Finance API database error: ' . $error->getMessage());
    if ($error->getCode() === '23000') {
        respond(409, ['error' => 'That record conflicts with existing data or references an invalid record.']);
    }
    respond(500, ['error' => 'A database error occurred. Check the PHP error log.']);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Finance API error: ' . $error->getMessage());
    respond(500, ['error' => 'A server error occurred. Check the PHP error log.']);
}
