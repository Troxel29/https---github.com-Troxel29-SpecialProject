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
    ];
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

    $action = $_GET['action'] ?? '';
    if ($action === 'session') {
        require_method('GET');
        if (!isset($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        $user = isset($_SESSION['user_id']) ? signed_in_user() : null;
        respond(200, ['csrf_token' => $_SESSION['csrf_token'], 'user' => $user]);
    }

    if (!in_array($action, ['signup', 'signin', 'signout', 'workspace', 'records'], true)) {
        respond(404, ['error' => 'Unknown API action.']);
    }

    verify_request_origin();
    if (in_array($action, ['signup', 'signin', 'signout', 'records'], true)) {
        require_method('POST');
        verify_csrf();
    } else {
        require_method('GET');
    }

    if ($action === 'signup') {
        $data = request_data();
        $emailInput = $data['email'] ?? null;
        $password = $data['password'] ?? null;
        if (!is_string($emailInput)) {
            respond(422, ['error' => 'Enter a valid email address.']);
        }
        $email = strtolower(trim($emailInput));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 320) {
            respond(422, ['error' => 'Enter a valid email address.']);
        }
        if (!is_string($password) || strlen($password) < 8 || strlen($password) > 72) {
            respond(422, ['error' => 'Password must be between 8 and 72 bytes.']);
        }
        $displayName = trim(explode('@', $email)[0]);
        $organizationName = mb_substr($displayName, 0, 105) . "'s Finance Workspace";

        $pdo->beginTransaction();
        $insertUser = $pdo->prepare('
            insert into app_users (id, email, display_name, password_hash)
            values (:id, :email, :display_name, :password_hash)
        ');
        $userId = uuid();
        $insertUser->execute([
            'id' => $userId,
            'email' => $email,
            'display_name' => $displayName,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ]);
        $insertOrganization = $pdo->prepare('
            insert into organizations (id, name, created_by)
            values (:id, :name, :created_by)
        ');
        $insertOrganization->execute([
            'id' => uuid(),
            'name' => $organizationName,
            'created_by' => $userId,
        ]);
        $pdo->commit();

        session_regenerate_id(true);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        $_SESSION['user_id'] = $userId;
        $_SESSION['email'] = $email;
        $_SESSION['display_name'] = $displayName;
        respond(201, ['csrf_token' => $_SESSION['csrf_token'], 'user' => signed_in_user()]);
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
            select id, email, display_name, password_hash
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
        respond(200, ['csrf_token' => $_SESSION['csrf_token'], 'user' => signed_in_user()]);
    }

    if ($action === 'signout') {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires' => time() - 42000,
                'path' => $params['path'],
                'secure' => $params['secure'],
                'httponly' => $params['httponly'],
                'samesite' => 'Strict',
            ]);
        }
        session_destroy();
        respond(200, ['success' => true]);
    }

    $user = signed_in_user();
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
            respond(200, ['user' => $user, 'membership' => null, 'accounts' => [], 'transactions' => [], 'budgets' => []]);
        }
        $organizationId = $membership['organization_id'];
        $accountsQuery = $pdo->prepare('select * from financial_accounts where organization_id = :organization_id order by created_at desc');
        $transactionsQuery = $pdo->prepare('select * from transactions where organization_id = :organization_id order by transaction_date desc');
        $budgetsQuery = $pdo->prepare('select * from budgets where organization_id = :organization_id order by period_start desc');
        foreach ([$accountsQuery, $transactionsQuery, $budgetsQuery] as $query) {
            $query->execute(['organization_id' => $organizationId]);
        }
        respond(200, [
            'user' => $user,
            'membership' => $membership,
            'accounts' => $accountsQuery->fetchAll(),
            'transactions' => $transactionsQuery->fetchAll(),
            'budgets' => $budgetsQuery->fetchAll(),
        ]);
    }

    if (!$membership) {
        respond(403, ['error' => 'This account is not assigned to a finance organization.']);
    }
    $data = request_data();
    $type = $data['type'] ?? '';
    $record = $data['record'] ?? null;
    if (!is_array($record)) {
        respond(422, ['error' => 'Invalid record.']);
    }
    $id = uuid();
    $organizationId = $membership['organization_id'];

    if ($type === 'account') {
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
