<?php
/*
 * Shared setup for the customer API: config, database, session, CSRF and
 * small helpers. Included by api/index.php only; this folder is not
 * reachable from the web (see api/lib/.htaccess).
 *
 * Config lives OUTSIDE public_html, at ~/itie_data/config.php on the
 * server (template: config.example.php). Locally, point ITIE_CONFIG at
 * your own copy.
 */

declare(strict_types=1);

const DAY = 86400;

function config(): array
{
    static $cfg = null;
    if ($cfg === null) {
        $path = getenv('ITIE_CONFIG') ?: dirname(__DIR__, 3) . '/itie_data/config.php';
        if (!is_file($path)) {
            fail(500, 'The site is not set up yet (missing config).');
        }
        $cfg = require $path;
    }
    return $cfg;
}

// ── Responses ──────────────────────────────────────────────────────────────

function respond(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode(['ok' => true] + $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(int $status, string $error): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
    exit;
}

// ── Database ───────────────────────────────────────────────────────────────

function db(): PDO
{
    static $pdo = null;
    if ($pdo !== null) return $pdo;

    $path = config()['db_path'];
    $fresh = !is_file($path);
    $pdo = new PDO('sqlite:' . $path, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    if ($fresh) @chmod($path, 0600);
    migrate($pdo);
    return $pdo;
}

function migrate(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS users (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            role       TEXT NOT NULL DEFAULT 'customer',
            name       TEXT NOT NULL,
            email      TEXT NOT NULL UNIQUE,
            phone      TEXT NOT NULL DEFAULT '',
            company    TEXT NOT NULL DEFAULT '',
            country    TEXT NOT NULL DEFAULT '',
            city       TEXT NOT NULL DEFAULT '',
            pass       TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            last_seen  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS notes (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            text       TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS activity (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            text       TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS quotes (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
            name        TEXT NOT NULL,
            company     TEXT NOT NULL DEFAULT '',
            phone       TEXT NOT NULL,
            email       TEXT NOT NULL,
            destination TEXT NOT NULL,
            details     TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'new',
            created_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS email_codes (
            user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            code_hash  TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            tries      INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS resets (
            token_hash TEXT PRIMARY KEY,
            user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS attempts (
            k  TEXT NOT NULL,
            at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS items (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL,
            sku         TEXT NOT NULL DEFAULT '',
            category    TEXT NOT NULL DEFAULT '',
            price_cents INTEGER NOT NULL DEFAULT 0,
            quantity    INTEGER NOT NULL DEFAULT 0,
            low_stock   INTEGER NOT NULL DEFAULT 1,
            notes       TEXT NOT NULL DEFAULT '',
            created_at  INTEGER NOT NULL,
            updated_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stock_moves (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id        INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
            change         INTEGER NOT NULL,
            quantity_after INTEGER NOT NULL,
            reason         TEXT NOT NULL DEFAULT '',
            created_at     INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS invoices (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            number         TEXT NOT NULL UNIQUE,
            user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
            bill_name      TEXT NOT NULL,
            bill_company   TEXT NOT NULL DEFAULT '',
            bill_email     TEXT NOT NULL DEFAULT '',
            bill_phone     TEXT NOT NULL DEFAULT '',
            bill_address   TEXT NOT NULL DEFAULT '',
            issue_date     TEXT NOT NULL,
            due_date       TEXT NOT NULL,
            vat_rate       REAL NOT NULL DEFAULT 15,
            subtotal_cents INTEGER NOT NULL,
            vat_cents      INTEGER NOT NULL,
            total_cents    INTEGER NOT NULL,
            notes          TEXT NOT NULL DEFAULT '',
            status         TEXT NOT NULL DEFAULT 'unpaid',
            paid_at        INTEGER,
            created_at     INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS invoice_lines (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
            item_id     INTEGER REFERENCES items(id) ON DELETE SET NULL,
            description TEXT NOT NULL,
            qty         INTEGER NOT NULL,
            unit_cents  INTEGER NOT NULL,
            line_cents  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
            k TEXT PRIMARY KEY,
            v TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS calc_lines (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            position     INTEGER NOT NULL DEFAULT 0,
            label        TEXT NOT NULL,
            kind         TEXT NOT NULL,
            rate         REAL NOT NULL DEFAULT 0,
            amount_cents INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_attempts_k ON attempts(k, at);
        CREATE INDEX IF NOT EXISTS idx_moves_item ON stock_moves(item_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_lines_invoice ON invoice_lines(invoice_id);
        CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_quotes_user ON quotes(user_id, created_at);
    ");

    // Columns added after the first release. Existing databases get them on the next request.
    add_columns($pdo, 'quotes', ['country' => "TEXT NOT NULL DEFAULT ''"]);
    // Accounts made before email codes existed (and by the admin) count as confirmed.
    add_columns($pdo, 'users', ['email_verified' => 'INTEGER NOT NULL DEFAULT 1']);
    add_columns($pdo, 'items', [
        'kind' => "TEXT NOT NULL DEFAULT 'other'",
        'make' => "TEXT NOT NULL DEFAULT ''",
        'model' => "TEXT NOT NULL DEFAULT ''",
        'grade' => "TEXT NOT NULL DEFAULT ''",
        'year' => 'INTEGER',
        'mileage_km' => 'INTEGER',
        'engine_cc' => 'INTEGER',
        'chassis_no' => "TEXT NOT NULL DEFAULT ''",
        'color' => "TEXT NOT NULL DEFAULT ''",
        'condition' => "TEXT NOT NULL DEFAULT ''",
        // Shown on the public Vehicles page (only when show_on_site = 1 and in stock).
        'body_type' => "TEXT NOT NULL DEFAULT ''",
        'transmission' => "TEXT NOT NULL DEFAULT ''",
        'fuel' => "TEXT NOT NULL DEFAULT ''",
        'description' => "TEXT NOT NULL DEFAULT ''",
        'show_on_site' => 'INTEGER NOT NULL DEFAULT 0',
        'photos' => "TEXT NOT NULL DEFAULT '[]'",
    ]);
    // A short "what's included" line under each calculator charge.
    add_columns($pdo, 'calc_lines', ['note' => "TEXT NOT NULL DEFAULT ''"]);

    // First run: create the admin login from config.
    $hasAdmin = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
    $cfg = config();
    if (!$hasAdmin && !empty($cfg['admin_email']) && !empty($cfg['admin_password_hash'])) {
        $now = time();
        $pdo->prepare("INSERT INTO users (role, name, email, pass, created_at, last_seen) VALUES ('admin', ?, ?, ?, ?, ?)")
            ->execute([$cfg['admin_name'] ?? 'Admin', strtolower($cfg['admin_email']), $cfg['admin_password_hash'], $now, $now]);
    }
}

function add_columns(PDO $pdo, string $table, array $columns): void
{
    $have = array_column($pdo->query("PRAGMA table_info($table)")->fetchAll(), 'name');
    foreach ($columns as $name => $definition) {
        if (!in_array($name, $have, true)) {
            $pdo->exec("ALTER TABLE $table ADD COLUMN \"$name\" $definition");
        }
    }
}

// ── Settings (editable from the admin page) ────────────────────────────────

function setting(string $key, ?string $default = null): ?string
{
    static $all = null;
    if ($all === null) {
        $all = db()->query('SELECT k, v FROM settings')->fetchAll(PDO::FETCH_KEY_PAIR);
    }
    return array_key_exists($key, $all) ? $all[$key] : $default;
}

function save_setting(string $key, string $value): void
{
    db()->prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')->execute([$key, $value]);
}

// ── Session + CSRF ─────────────────────────────────────────────────────────

function start_session(): void
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    session_name('itie_sid');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
}

function require_csrf(): void
{
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || !hash_equals($_SESSION['csrf'] ?? '', $sent)) {
        fail(403, 'Your session expired. Please reload the page and try again.');
    }
}

function current_user(): ?array
{
    $id = $_SESSION['uid'] ?? null;
    if (!$id) return null;
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([$id]);
    $user = $stmt->fetch();
    if (!$user) {
        unset($_SESSION['uid']);
        return null;
    }
    return $user;
}

function require_user(): array
{
    $user = current_user();
    if (!$user) fail(401, 'Please sign in.');
    if ($user['role'] === 'customer' && !(int) $user['email_verified']) {
        fail(403, 'Please confirm your email first. We sent you a code.');
    }
    return $user;
}

/**
 * Emails a new 6-digit code that confirms the account's email (15 minutes,
 * 5 tries). Returns the code only when config 'show_email_codes' is on — a
 * test site without email; never set it on the real site.
 */
function send_email_code(array $user): ?string
{
    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    db()->prepare('INSERT OR REPLACE INTO email_codes (user_id, code_hash, expires_at, tries) VALUES (?, ?, ?, 0)')
        ->execute([$user['id'], hash('sha256', $user['id'] . ':' . $code), time() + 900]);
    send_mail($user['email'], 'Your confirmation code: ' . $code,
        "Hello {$user['name']},\n\nYour code to confirm your email is:\n\n    $code\n\n"
        . "It works for 15 minutes. If you did not create an account, you can ignore this email.\n\n"
        . business()['name']);
    return !empty(config()['show_email_codes']) ? $code : null;
}

function require_admin(): array
{
    $user = require_user();
    if ($user['role'] !== 'admin') fail(403, 'Admins only.');
    return $user;
}

function sign_in(array $user): void
{
    session_regenerate_id(true);
    $_SESSION['uid'] = (int) $user['id'];
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

// ── Input ──────────────────────────────────────────────────────────────────

function body(): array
{
    static $data = null;
    if ($data === null) {
        $data = json_decode(file_get_contents('php://input') ?: '[]', true);
        if (!is_array($data)) $data = [];
    }
    return $data;
}

/** A trimmed single-line string from the request body, cut to $max characters. */
function field(string $name, int $max = 200): string
{
    $value = body()[$name] ?? '';
    if (!is_string($value)) return '';
    $value = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value) ?? '');
    return mb_substr($value, 0, $max);
}

/** Multi-line text: keeps line breaks, drops other control characters. */
function text_field(string $name, int $max = 4000): string
{
    $value = body()[$name] ?? '';
    if (!is_string($value)) return '';
    $value = preg_replace('/[\x00-\x09\x0B-\x1F\x7F]+/u', '', str_replace("\r\n", "\n", $value)) ?? '';
    return mb_substr(trim($value), 0, $max);
}

/** A phone number; a box holding only a country code ("+264") counts as empty. */
function phone_field(string $name = 'phone'): string
{
    $phone = field($name, 40);
    return preg_match('/^\+\d{1,4}$/', $phone) ? '' : $phone;
}

function email_field(string $name = 'email'): string
{
    return strtolower(field($name, 190));
}

function valid_email(string $email): bool
{
    return (bool) filter_var($email, FILTER_VALIDATE_EMAIL);
}

/** A money amount ("289000", "289,000.50" or a number) as whole cents, or null if it isn't one. */
function money_cents($value): ?int
{
    if (is_int($value) || is_float($value)) $value = (string) $value;
    if (!is_string($value)) return null;
    $value = str_replace([',', ' ', 'N$'], '', trim($value));
    if ($value === '' || !preg_match('/^\d{1,10}(\.\d{1,2})?$/', $value)) return null;
    return (int) round(((float) $value) * 100);
}

/** A whole number from the request body (ints or numeric strings), or null. */
function int_field(string $name): ?int
{
    $value = body()[$name] ?? null;
    if (is_int($value)) return $value;
    if (is_string($value) && preg_match('/^-?\d{1,9}$/', trim($value))) return (int) trim($value);
    return null;
}

/** A YYYY-MM-DD date from the request body, or '' if missing or invalid. */
function date_field(string $name): string
{
    $value = field($name, 10);
    $d = DateTime::createFromFormat('!Y-m-d', $value);
    return $d && $d->format('Y-m-d') === $value ? $value : '';
}

/** The seller details printed on invoices: Admin > Settings first, then config.php, then defaults. */
function business(): array
{
    $cfg = config();
    $pick = function (string $key, string $cfgKey, string $default) use ($cfg): string {
        $v = setting($key);
        if ($v !== null && $v !== '') return $v;
        return (string) ($cfg[$cfgKey] ?? $default);
    };
    return [
        'name' => $pick('business_name', 'business_name', 'IT Import & Export CC'),
        'address' => $pick('business_address', 'business_address', "Walvis Bay\nNamibia"),
        'phone' => $pick('business_phone', 'business_phone', ''),
        'email' => $pick('business_email', 'business_email', (string) ($cfg['notify_email'] ?? '')),
        'vat_number' => $pick('business_vat_number', 'business_vat_number', ''),
        'bank' => $pick('business_bank', 'business_bank_details', ''),
        'currency' => $pick('currency', 'currency', 'N$'),
        'vat_rate' => (float) $pick('default_vat_rate', 'default_vat_rate', '15'),
    ];
}

/** Changes an item's stock by $change and records why. Fails if it would go below zero. */
function move_stock(int $itemId, int $change, string $reason): int
{
    $stmt = db()->prepare('SELECT name, quantity FROM items WHERE id = ?');
    $stmt->execute([$itemId]);
    $item = $stmt->fetch();
    if (!$item) fail(404, 'Item not found.');
    $after = (int) $item['quantity'] + $change;
    if ($after < 0) fail(422, "Only {$item['quantity']} of \"{$item['name']}\" in stock.");
    db()->prepare('UPDATE items SET quantity = ?, updated_at = ? WHERE id = ?')->execute([$after, time(), $itemId]);
    db()->prepare('INSERT INTO stock_moves (item_id, change, quantity_after, reason, created_at) VALUES (?, ?, ?, ?, ?)')
        ->execute([$itemId, $change, $after, $reason, time()]);
    return $after;
}

// ── Rate limits ────────────────────────────────────────────────────────────

function client_ip(): string
{
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}

function too_many(string $key, int $limit, int $window): bool
{
    $stmt = db()->prepare('SELECT COUNT(*) FROM attempts WHERE k = ? AND at > ?');
    $stmt->execute([$key, time() - $window]);
    return (int) $stmt->fetchColumn() >= $limit;
}

function record_attempt(string $key): void
{
    db()->prepare('INSERT INTO attempts (k, at) VALUES (?, ?)')->execute([$key, time()]);
    // Keep the table small.
    if (random_int(1, 50) === 1) {
        db()->prepare('DELETE FROM attempts WHERE at < ?')->execute([time() - DAY]);
    }
}

function clear_attempts(string $key): void
{
    db()->prepare('DELETE FROM attempts WHERE k = ?')->execute([$key]);
}

// ── Helpers ────────────────────────────────────────────────────────────────

function log_activity(int $userId, string $text): void
{
    db()->prepare('INSERT INTO activity (user_id, text, created_at) VALUES (?, ?, ?)')
        ->execute([$userId, $text, time()]);
}

function touch_user(array $user): void
{
    if (time() - (int) $user['last_seen'] > 300) {
        db()->prepare('UPDATE users SET last_seen = ? WHERE id = ?')->execute([time(), $user['id']]);
    }
}

/** The fields the browser is allowed to see. Never includes the password hash. */
function public_user(array $user): array
{
    return [
        'id' => (int) $user['id'],
        'role' => $user['role'],
        'name' => $user['name'],
        'email' => is_placeholder_email($user['email']) ? '' : $user['email'],
        'phone' => $user['phone'],
        'company' => $user['company'],
        'country' => $user['country'],
        'city' => $user['city'],
        'email_verified' => (bool) (int) ($user['email_verified'] ?? 1),
        'created_at' => (int) $user['created_at'],
        'last_seen' => (int) $user['last_seen'],
    ];
}

/** Customers the admin adds without an email get a unique stand-in address that never receives mail. */
const NO_EMAIL_DOMAIN = '@no-email.invalid';

function is_placeholder_email(string $email): bool
{
    return str_ends_with($email, NO_EMAIL_DOMAIN);
}

function placeholder_email(): string
{
    return 'customer-' . bin2hex(random_bytes(6)) . NO_EMAIL_DOMAIN;
}

function send_mail(string $to, string $subject, string $body, string $replyTo = ''): bool
{
    $cfg = config();
    if (empty($cfg['mail_from']) || !valid_email($to) || is_placeholder_email($to)) return false;
    $headers = [
        'From: ' . ($cfg['mail_from_name'] ?? 'IT Import & Export') . ' <' . $cfg['mail_from'] . '>',
        'Content-Type: text/plain; charset=UTF-8',
        'MIME-Version: 1.0',
    ];
    if ($replyTo !== '' && valid_email($replyTo)) $headers[] = 'Reply-To: ' . $replyTo;
    return @mail($to, mb_encode_mimeheader($subject, 'UTF-8'), $body, implode("\r\n", $headers));
}

// ── Car photos ─────────────────────────────────────────────────────────────
// Stored next to the database (outside public_html) and served through
// api/index.php?action=photo, so nothing uploaded can ever run as code.

const PHOTO_TYPES = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp'];
const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const PHOTOS_PER_CAR = 12;

function photo_dir(): string
{
    $dir = config()['photos_dir'] ?? dirname(config()['db_path']) . '/photos';
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) fail(500, 'Could not create the photo folder.');
    return $dir;
}

function valid_photo_name(string $name): bool
{
    return (bool) preg_match('/^[0-9a-f]{32}\.(jpg|png|webp)$/', $name);
}

/** Saves a data: URL or base64 image; returns its file name. */
function save_photo(string $data): string
{
    $data = preg_replace('#^data:image/[a-z]+;base64,#', '', $data) ?? '';
    $bytes = base64_decode($data, true);
    if ($bytes === false || $bytes === '') fail(422, 'That photo could not be read. Try a JPG or PNG picture.');
    if (strlen($bytes) > PHOTO_MAX_BYTES) fail(422, 'That photo is too big (4 MB at most).');
    $info = @getimagesizefromstring($bytes);
    if (!$info || !isset(PHOTO_TYPES[$info[2]])) fail(422, 'Only JPG, PNG or WebP pictures can be added.');
    if ($info[0] < 200 || $info[1] < 150) fail(422, 'That picture is too small. Use a photo at least 200 × 150 pixels.');
    $name = bin2hex(random_bytes(16)) . '.' . PHOTO_TYPES[$info[2]];
    if (file_put_contents(photo_dir() . '/' . $name, $bytes, LOCK_EX) === false) fail(500, 'Could not save the photo.');
    return $name;
}

function delete_photo_file(string $name): void
{
    if (valid_photo_name($name)) @unlink(photo_dir() . '/' . $name);
}

function item_photos(array $item): array
{
    $list = json_decode((string) ($item['photos'] ?? '[]'), true);
    return is_array($list) ? array_values(array_filter($list, fn ($n) => is_string($n) && valid_photo_name($n))) : [];
}

function photo_url(string $name): string
{
    return '/api/index.php?action=photo&f=' . $name;
}

