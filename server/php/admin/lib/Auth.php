<?php
declare(strict_types=1);

/**
 * Session auth for the admin: HttpOnly + SameSite cookie, rolling idle timeout
 * (2h, same as the Payload setup), per-account lockout (5 attempts → 10 min),
 * per-IP login throttle, a CSRF token required on every state-changing call and an
 * optional second factor (TOTP, lib/TwoFactor.php).
 */
final class Auth
{
    private const IDLE_SECONDS = 7200;
    private const MAX_ATTEMPTS = 5;
    private const LOCK_SECONDS = 600;
    private const MIN_PASSWORD = 12;
    private const PENDING_2FA_SECONDS = 300;

    public static function start(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        ini_set('session.cookie_httponly', '1');
        // PHP's own cleanup would otherwise drop idle sessions after ~24 min (its default), long before our 2 h rule.
        ini_set('session.gc_maxlifetime', (string) self::IDLE_SECONDS);
        session_name('cc_admin');
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => cc_is_https(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();
        $now = time();
        if (isset($_SESSION['last_seen']) && ($now - (int) $_SESSION['last_seen']) > self::IDLE_SECONDS) {
            $_SESSION = [];
            session_regenerate_id(true);
        }
        $_SESSION['last_seen'] = $now;
        if (empty($_SESSION['csrf'])) {
            $_SESSION['csrf'] = cc_random_hex(32);
        }
    }

    public static function csrfToken(): string
    {
        return (string) ($_SESSION['csrf'] ?? '');
    }

    public static function requireCsrf(): void
    {
        $sent = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
        if ($sent === '' || !hash_equals(self::csrfToken(), $sent)) {
            Http::fail(403, 'bad_csrf', 'انتهت صلاحية الجلسة. حدّث الصفحة وحاول مرة أخرى.');
        }
    }

    /** @return array<string,mixed>|null */
    public static function user(): ?array
    {
        $id = (int) ($_SESSION['uid'] ?? 0);
        if ($id <= 0) {
            return null;
        }
        $row = Db::one('SELECT id, email, name, role FROM users WHERE id = ?', [$id]);
        if ($row === null) {
            unset($_SESSION['uid']);
            return null;
        }
        return ['id' => (int) $row['id'], 'email' => $row['email'], 'name' => $row['name'], 'role' => $row['role']];
    }

    /**
     * A signed-in account, whether or not it has a second factor yet. Only the session and two-factor enrolment
     * routes use this directly; everything else goes through requireUser().
     * @return array<string,mixed>
     */
    public static function requireSignedIn(): array
    {
        $user = self::user();
        if ($user === null) {
            Http::fail(401, 'unauthenticated', 'سجّل الدخول أولًا.');
        }
        return $user;
    }

    /** @return array<string,mixed> */
    public static function requireUser(): array
    {
        $user = self::requireSignedIn();
        // config 'require_2fa': until the account enrols, the only thing it can do is enrol.
        if (TwoFactor::required() && !TwoFactor::isEnabled((int) $user['id'])) {
            Http::fail(403, 'twofa_setup_required', 'فعّل التحقق بخطوتين على حسابك أولًا.');
        }
        return $user;
    }

    /** @return array<string,mixed> */
    public static function requireAdmin(): array
    {
        $user = self::requireUser();
        if ($user['role'] !== 'admin') {
            Http::fail(403, 'forbidden', 'هذه العملية للمدير فقط.');
        }
        return $user;
    }

    /**
     * First step of a sign-in. Returns the user when the password is enough, or null when the account has a second
     * factor: the session then only remembers that a code is awaited (see loginSecondFactor()).
     * @return array<string,mixed>|null
     */
    public static function login(string $email, string $password): ?array
    {
        $email = strtolower(trim($email));
        if (!RateLimit::hit('login-ip:' . cc_client_ip(), 30, 600)) {
            Http::fail(429, 'rate_limited', 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.');
        }
        $user = Db::one('SELECT * FROM users WHERE email = ?', [$email]);
        $generic = 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
        if ($user === null) {
            // Equalise timing so unknown accounts can't be told apart.
            password_verify($password, '$2y$10$WK1hng3OzwIgwmu3liRnueHkSvlTMEAQ/W1kSC3A0Pv4xj79liurq');
            // no user id and no e-mail address are stored, only the event and the client IP.
            Audit::log(null, 'login_failed_unknown', null, null);
            Http::fail(401, 'bad_credentials', $generic);
        }
        $lockedUntil = $user['locked_until'] !== null ? strtotime((string) $user['locked_until'] . ' UTC') : 0;
        if ($lockedUntil && $lockedUntil > time()) {
            $minutes = max(1, (int) ceil(($lockedUntil - time()) / 60));
            Audit::log((int) $user['id'], 'login_blocked', null, null); 
            Http::fail(423, 'locked', "الحساب مقفل مؤقتًا بسبب محاولات خاطئة. حاول بعد {$minutes} دقيقة.");
        }
        if (!password_verify($password, (string) $user['password_hash'])) {
            $attempts = (int) $user['failed_attempts'] + 1;
            Audit::log((int) $user['id'], 'login_failed', null, null); 
            if ($attempts >= self::MAX_ATTEMPTS) {
                Db::run('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?',
                    [gmdate('Y-m-d H:i:s', time() + self::LOCK_SECONDS), $user['id']]);
                Audit::log((int) $user['id'], 'account_locked', null, null); 
            } else {
                Db::run('UPDATE users SET failed_attempts = ? WHERE id = ?', [$attempts, $user['id']]);
            }
            Http::fail(401, 'bad_credentials', $generic);
        }
        if (password_needs_rehash((string) $user['password_hash'], self::algo())) {
            Db::run('UPDATE users SET password_hash = ? WHERE id = ?', [self::hash($password), $user['id']]);
        }
        if (TwoFactor::isEnabled((int) $user['id'])) {
            // The password alone opens nothing: no uid in the session until the code is right. failed_attempts is
            // deliberately NOT reset here — otherwise someone who has the password could clear the counter between
            // code guesses and try the six digits forever.
            session_regenerate_id(true);
            unset($_SESSION['uid']);
            $_SESSION['pending_2fa'] = ['uid' => (int) $user['id'], 'exp' => time() + self::PENDING_2FA_SECONDS];
            $_SESSION['csrf'] = cc_random_hex(32);
            $_SESSION['last_seen'] = time();
            Audit::log((int) $user['id'], 'login_password_ok', null, null);
            return null;
        }
        return self::completeLogin($user);
    }

    /** True while a correct password is waiting for its second factor in this session. */
    public static function twoFactorPending(): bool
    {
        $pending = $_SESSION['pending_2fa'] ?? null;
        if (!is_array($pending) || (int) ($pending['exp'] ?? 0) < time()) {
            unset($_SESSION['pending_2fa']);
            return false;
        }
        return true;
    }

    /**
     * Second step of a sign-in: the app code or a recovery code. A wrong code counts against the same lockout as a
     * wrong password (5 → 10 minutes), so six digits cannot be brute-forced.
     * @return array<string,mixed>
     */
    public static function loginSecondFactor(string $code): array
    {
        if (!RateLimit::hit('login-ip:' . cc_client_ip(), 30, 600)) {
            Http::fail(429, 'rate_limited', 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.');
        }
        if (!self::twoFactorPending()) {
            Http::fail(401, 'twofa_expired', 'انتهت مهلة إدخال الرمز. سجّل الدخول بكلمة المرور مرة أخرى.');
        }
        $userId = (int) $_SESSION['pending_2fa']['uid'];
        $user = Db::one('SELECT * FROM users WHERE id = ?', [$userId]);
        if ($user === null) {
            unset($_SESSION['pending_2fa']);
            Http::fail(401, 'twofa_expired', 'سجّل الدخول بكلمة المرور مرة أخرى.');
        }
        $lockedUntil = $user['locked_until'] !== null ? strtotime((string) $user['locked_until'] . ' UTC') : 0;
        if ($lockedUntil && $lockedUntil > time()) {
            unset($_SESSION['pending_2fa']);
            $minutes = max(1, (int) ceil(($lockedUntil - time()) / 60));
            Audit::log($userId, 'login_blocked', null, null);
            Http::fail(423, 'locked', "الحساب مقفل مؤقتًا بسبب محاولات خاطئة. حاول بعد {$minutes} دقيقة.");
        }
        if (!TwoFactor::verify($userId, $code)) {
            $attempts = (int) $user['failed_attempts'] + 1;
            Audit::log($userId, 'login_2fa_failed', null, null);
            if ($attempts >= self::MAX_ATTEMPTS) {
                Db::run('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?',
                    [gmdate('Y-m-d H:i:s', time() + self::LOCK_SECONDS), $userId]);
                Audit::log($userId, 'account_locked', null, null);
                unset($_SESSION['pending_2fa']);
            } else {
                Db::run('UPDATE users SET failed_attempts = ? WHERE id = ?', [$attempts, $userId]);
            }
            Http::fail(401, 'bad_code', 'الرمز غير صحيح. اكتب الرمز الظاهر الآن في تطبيق المصادقة.');
        }
        return self::completeLogin($user);
    }

    /** @param array<string,mixed> $user @return array<string,mixed> */
    private static function completeLogin(array $user): array
    {
        Db::run('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
            [cc_now(), $user['id']]);
        session_regenerate_id(true);
        unset($_SESSION['pending_2fa'], $_SESSION['totp_setup']);
        $_SESSION['uid'] = (int) $user['id'];
        $_SESSION['csrf'] = cc_random_hex(32);
        $_SESSION['last_seen'] = time();
        Audit::log((int) $user['id'], 'login', null, null);
        return ['id' => (int) $user['id'], 'email' => $user['email'], 'name' => $user['name'], 'role' => $user['role']];
    }

    public static function logout(): void
    {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'],
                'httponly' => true, 'samesite' => 'Lax',
            ]);
        }
        session_destroy();
    }

    public static function algo(): string|int
    {
        return defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    }

    public static function hash(string $password): string
    {
        return password_hash($password, self::algo());
    }

    /** @return list<string> error messages */
    public static function passwordProblems(string $password): array
    {
        $problems = [];
        if (mb_strlen($password) < self::MIN_PASSWORD) {
            $problems[] = 'كلمة المرور يجب ألا تقل عن ' . self::MIN_PASSWORD . ' حرفًا.';
        }
        if (mb_strlen($password) > 200) {
            $problems[] = 'كلمة المرور طويلة جدًا.';
        }
        return $problems;
    }
}

final class RateLimit
{
    /** Returns false when the bucket is over its limit for the current window. */
    public static function hit(string $bucket, int $limit, int $windowSeconds): bool
    {
        $window = intdiv(time(), $windowSeconds) * $windowSeconds;
        $bucket = substr($bucket, 0, 120);
        $changed = Db::run('UPDATE rate_limits SET hits = hits + 1 WHERE bucket = ? AND window_start = ?', [$bucket, $window]);
        if ($changed === 0) {
            try {
                Db::run('INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)', [$bucket, $window]);
            } catch (PDOException $e) {
                if (!Db::isUniqueViolation($e)) {
                    throw $e;
                }
                Db::run('UPDATE rate_limits SET hits = hits + 1 WHERE bucket = ? AND window_start = ?', [$bucket, $window]);
            }
        }
        if (random_int(1, 100) === 1) {
            Db::run('DELETE FROM rate_limits WHERE window_start < ?', [time() - 86400]);
        }
        $hits = (int) Db::value('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?', [$bucket, $window]);
        return $hits <= $limit;
    }
}

final class Audit
{
    public static function log(?int $userId, string $action, ?string $collection, ?int $docId): void
    {
        try {
            Db::run(
                'INSERT INTO audit_log (user_id, action, collection, doc_id, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                [$userId, $action, $collection, $docId, substr(cc_client_ip(), 0, 45), cc_now()]
            );
        } catch (Throwable $e) {
            error_log('CC admin audit failed: ' . $e->getMessage());
        }
    }
}
