<?php
declare(strict_types=1);

/**
 * Second factor for admin and editor accounts: TOTP, RFC 6238 — the six-digit code of Google
 * Authenticator, Microsoft Authenticator, Authy, 1Password and the like. No SMS, no e-mail, no third-party service.
 *
 *  - secret: 160 random bits, shown once as a QR code / base32 text while the account is enrolling
 *  - code: HMAC-SHA1, 30-second step, 6 digits; the step before and after are accepted (clock drift)
 *  - replay: the last accepted step is stored, so a code that was used once is never accepted again
 *  - recovery codes: 10 one-time codes shown once at enrolment, stored only as SHA-256 hashes
 *  - guessing: every wrong code counts against the same account lockout as a wrong password (see Auth)
 *
 * Its own table (user_totp), created on first use like the other late additions, so no ALTER on `users` is needed.
 */
final class TwoFactor
{
    private const STEP = 30;
    private const DIGITS = 6;
    private const WINDOW = 1;
    private const SETUP_SECONDS = 900;
    private const RECOVERY_COUNT = 10;
    private const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    private const ISSUER = 'Code & Canvas';

    private static bool $schemaReady = false;

    /* ───────────── schema ───────────── */

    public static function ensureSchema(): void
    {
        if (self::$schemaReady) {
            return;
        }
        try {
            Db::value('SELECT user_id FROM user_totp WHERE 1 = 0');
        } catch (PDOException $e) {
            if (!(str_contains($e->getMessage(), 'no such table') || (string) $e->getCode() === '42S02')) {
                throw $e;
            }
            Db::pdo()->exec(self::createStatement());
        }
        self::$schemaReady = true;
    }

    private static function createStatement(): string
    {
        return 'CREATE TABLE IF NOT EXISTS user_totp (user_id INTEGER PRIMARY KEY, secret TEXT NOT NULL, last_step INTEGER NOT NULL DEFAULT 0,
            recovery TEXT NOT NULL, enabled_at TEXT NOT NULL, updated_at TEXT NOT NULL)';
    }

    /* ───────────── state ───────────── */

    /** cc-data/admin/config.php 'require_2fa' => true: an account without a second factor can only reach the enrolment screen. */
    public static function required(): bool
    {
        return (bool) cc_cfg('require_2fa', false);
    }

    /** @return array<string,mixed>|null */
    private static function row(int $userId): ?array
    {
        self::ensureSchema();
        return Db::one('SELECT * FROM user_totp WHERE user_id = ?', [$userId]);
    }

    public static function isEnabled(int $userId): bool
    {
        return $userId > 0 && self::row($userId) !== null;
    }

    /** @return list<int> ids of the accounts that have a second factor (for the users screen) */
    public static function enabledIds(): array
    {
        self::ensureSchema();
        return array_map(static fn (array $r): int => (int) $r['user_id'], Db::all('SELECT user_id FROM user_totp'));
    }

    /** @return array{enabled:bool,enabledAt:?string,recoveryLeft:int,required:bool} */
    public static function status(int $userId): array
    {
        $row = self::row($userId);
        return [
            'enabled' => $row !== null,
            'enabledAt' => $row !== null ? cc_iso((string) $row['enabled_at']) : null,
            'recoveryLeft' => $row !== null ? count(self::recoveryHashes($row)) : 0,
            'required' => self::required(),
        ];
    }

    /* ───────────── enrolment ───────────── */

    /**
     * Step 1: a fresh secret, kept in the session until the first code proves the app has it. Nothing is stored yet,
     * so abandoning the screen leaves the account exactly as it was.
     * @param array<string,mixed> $user @return array{secret:string,uri:string,account:string,issuer:string}
     */
    public static function beginSetup(array $user): array
    {
        if (self::isEnabled((int) $user['id'])) {
            Http::fail(409, 'twofa_already_enabled', 'التحقق بخطوتين مفعّل بالفعل على حسابك.');
        }
        $secret = self::base32Encode(random_bytes(20));
        $_SESSION['totp_setup'] = ['uid' => (int) $user['id'], 'secret' => $secret, 'exp' => time() + self::SETUP_SECONDS];
        $account = (string) $user['email'];
        $uri = 'otpauth://totp/' . rawurlencode(self::ISSUER . ':' . $account)
            . '?secret=' . $secret . '&issuer=' . rawurlencode(self::ISSUER) . '&algorithm=SHA1&digits=' . self::DIGITS . '&period=' . self::STEP;
        return ['secret' => $secret, 'uri' => $uri, 'account' => $account, 'issuer' => self::ISSUER];
    }

    /**
     * Step 2: the first code from the app switches the second factor on and returns the recovery codes (shown once).
     * @param array<string,mixed> $user @return array{ok:bool,recoveryCodes:list<string>}
     */
    public static function enable(array $user, string $code): array
    {
        $userId = (int) $user['id'];
        if (!RateLimit::hit('twofa-enable:' . $userId, 10, 600)) {
            Http::fail(429, 'rate_limited', 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.');
        }
        $pending = $_SESSION['totp_setup'] ?? null;
        if (!is_array($pending) || (int) ($pending['uid'] ?? 0) !== $userId || (int) ($pending['exp'] ?? 0) < time()) {
            unset($_SESSION['totp_setup']);
            Http::fail(409, 'twofa_setup_expired', 'انتهت مهلة الإعداد. ابدأ من جديد وامسح الرمز مرة أخرى.');
        }
        if (self::isEnabled($userId)) {
            Http::fail(409, 'twofa_already_enabled', 'التحقق بخطوتين مفعّل بالفعل على حسابك.');
        }
        $step = self::matchStep((string) $pending['secret'], $code, 0);
        if ($step === null) {
            Http::fail(422, 'bad_code', 'الرمز غير صحيح. اكتب الرمز الظاهر الآن في التطبيق.', ['errors' => ['code' => 'الرمز غير صحيح.']]);
        }
        $codes = self::newRecoveryCodes();
        $now = cc_now();
        Db::run(
            'INSERT INTO user_totp (user_id, secret, last_step, recovery, enabled_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [$userId, (string) $pending['secret'], $step, cc_json(array_map([self::class, 'hashRecovery'], $codes)), $now, $now]
        );
        unset($_SESSION['totp_setup']);
        Audit::log($userId, 'twofa_enabled', 'users', $userId);
        return ['ok' => true, 'recoveryCodes' => $codes];
    }

    /**
     * Switching it off needs the password and a current code (or a recovery code): a stolen open session alone
     * cannot remove the second factor. @param array<string,mixed> $user
     */
    public static function disable(array $user, string $password, string $code): void
    {
        $userId = (int) $user['id'];
        self::reauth($userId, $password, $code);
        Db::run('DELETE FROM user_totp WHERE user_id = ?', [$userId]);
        Audit::log($userId, 'twofa_disabled', 'users', $userId);
    }

    /** New recovery codes (the old ones stop working). Same proof as switching off. @param array<string,mixed> $user @return list<string> */
    public static function regenerateRecovery(array $user, string $password, string $code): array
    {
        $userId = (int) $user['id'];
        self::reauth($userId, $password, $code);
        $codes = self::newRecoveryCodes();
        Db::run('UPDATE user_totp SET recovery = ?, updated_at = ? WHERE user_id = ?',
            [cc_json(array_map([self::class, 'hashRecovery'], $codes)), cc_now(), $userId]);
        Audit::log($userId, 'twofa_recovery_regenerated', 'users', $userId);
        return $codes;
    }

    private static function reauth(int $userId, string $password, string $code): void
    {
        if (!self::isEnabled($userId)) {
            Http::fail(409, 'twofa_not_enabled', 'التحقق بخطوتين غير مفعّل على حسابك.');
        }
        if (!RateLimit::hit('twofa-reauth:' . $userId, 10, 600)) {
            Http::fail(429, 'rate_limited', 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.');
        }
        $hash = (string) Db::value('SELECT password_hash FROM users WHERE id = ?', [$userId]);
        if ($hash === '' || !password_verify($password, $hash)) {
            Audit::log($userId, 'twofa_reauth_failed', 'users', $userId);
            Http::fail(422, 'bad_password', 'كلمة المرور غير صحيحة.', ['errors' => ['password' => 'كلمة المرور غير صحيحة.']]);
        }
        if (!self::verify($userId, $code)) {
            Audit::log($userId, 'twofa_reauth_failed', 'users', $userId);
            Http::fail(422, 'bad_code', 'الرمز غير صحيح.', ['errors' => ['code' => 'الرمز غير صحيح.']]);
        }
    }

    /** An admin clears a colleague's second factor (lost phone). The colleague enrols again at the next sign-in. @param array<string,mixed> $actor */
    public static function resetFor(int $targetId, array $actor): void
    {
        if ($targetId === (int) $actor['id']) {
            Http::fail(422, 'validation', 'لإيقاف التحقق على حسابك استخدم شاشة «التحقق بخطوتين» (كلمة المرور + رمز).');
        }
        if (Db::value('SELECT id FROM users WHERE id = ?', [$targetId]) === null) {
            Http::fail(404, 'not_found', 'المستخدم غير موجود.');
        }
        self::ensureSchema();
        Db::run('DELETE FROM user_totp WHERE user_id = ?', [$targetId]);
        Audit::log((int) $actor['id'], 'twofa_reset', 'users', $targetId);
    }

    /** Called when an account is deleted. */
    public static function forget(int $userId): void
    {
        try {
            self::ensureSchema();
            Db::run('DELETE FROM user_totp WHERE user_id = ?', [$userId]);
        } catch (Throwable $e) {
            error_log('CC two-factor cleanup failed: ' . $e->getMessage());
        }
    }

    /* ───────────── verification ───────────── */

    /**
     * True when $code is the account's current app code (never accepted twice) or one of its unused recovery codes
     * (consumed here). Counting wrong attempts is the caller's job.
     */
    public static function verify(int $userId, string $code): bool
    {
        $row = self::row($userId);
        if ($row === null) {
            return false;
        }
        $clean = self::normalize($code);
        if ($clean === '') {
            return false;
        }
        if (preg_match('/^\d{' . self::DIGITS . '}$/', $clean) === 1) {
            $step = self::matchStep((string) $row['secret'], $clean, (int) $row['last_step']);
            if ($step === null) {
                return false;
            }
            // Conditional update: of two parallel requests with the same code only one moves last_step forward.
            return Db::run('UPDATE user_totp SET last_step = ?, updated_at = ? WHERE user_id = ? AND last_step < ?',
                [$step, cc_now(), $userId, $step]) === 1;
        }
        $hashes = self::recoveryHashes($row);
        $given = self::hashRecovery($clean);
        foreach ($hashes as $i => $hash) {
            if (hash_equals($hash, $given)) {
                unset($hashes[$i]);
                $changed = Db::run('UPDATE user_totp SET recovery = ?, updated_at = ? WHERE user_id = ? AND recovery = ?',
                    [cc_json(array_values($hashes)), cc_now(), $userId, (string) $row['recovery']]);
                if ($changed === 1) {
                    Audit::log($userId, 'twofa_recovery_used', 'users', $userId);
                    return true;
                }
                return false; // the same code raced in a parallel request: only one wins
            }
        }
        return false;
    }

    /** The step whose code equals $code, newer than $afterStep and inside the drift window; null when none. */
    private static function matchStep(string $secret, string $code, int $afterStep, ?int $now = null): ?int
    {
        $clean = self::normalize($code);
        if (preg_match('/^\d{' . self::DIGITS . '}$/', $clean) !== 1) {
            return null;
        }
        $key = self::base32Decode($secret);
        if ($key === '') {
            return null;
        }
        $current = intdiv($now ?? time(), self::STEP);
        $found = null;
        for ($offset = -self::WINDOW; $offset <= self::WINDOW; $offset++) {
            $step = $current + $offset;
            // no early exit: every candidate is compared, so timing does not tell which step matched
            if ($step > $afterStep && hash_equals(self::codeAt($key, $step), $clean)) {
                $found = $step;
            }
        }
        return $found;
    }

    /** RFC 4226 dynamic truncation of HMAC-SHA1(key, counter). */
    public static function codeAt(string $key, int $counter): string
    {
        $hash = hash_hmac('sha1', pack('J', $counter), $key, true);
        $offset = ord($hash[19]) & 0x0F;
        $value = ((ord($hash[$offset]) & 0x7F) << 24) | (ord($hash[$offset + 1]) << 16) | (ord($hash[$offset + 2]) << 8) | ord($hash[$offset + 3]);
        return str_pad((string) ($value % (10 ** self::DIGITS)), self::DIGITS, '0', STR_PAD_LEFT);
    }

    /** Spaces and dashes are how people read codes aloud; Arabic digits are what an Arabic keyboard types. */
    private static function normalize(string $code): string
    {
        $code = cc_ascii_digits(trim($code));
        if (strlen($code) > 64) {
            return '';
        }
        return strtoupper((string) preg_replace('/[\s-]+/', '', $code));
    }

    /* ───────────── recovery codes ───────────── */

    /** @return list<string> e.g. «K7QF-2MXB-9TRD» (60 random bits each) */
    private static function newRecoveryCodes(): array
    {
        $codes = [];
        for ($i = 0; $i < self::RECOVERY_COUNT; $i++) {
            $raw = substr(self::base32Encode(random_bytes(8)), 0, 12);
            $codes[] = implode('-', str_split($raw, 4));
        }
        return $codes;
    }

    private static function hashRecovery(string $code): string
    {
        return hash('sha256', 'cc-2fa-recovery:' . self::normalize($code));
    }

    /** @param array<string,mixed> $row @return array<int,string> */
    private static function recoveryHashes(array $row): array
    {
        $list = json_decode((string) ($row['recovery'] ?? '[]'), true);
        return is_array($list) ? array_values(array_filter($list, 'is_string')) : [];
    }

    /* ───────────── base32 (RFC 4648, no padding) ───────────── */

    public static function base32Encode(string $bytes): string
    {
        $bits = '';
        foreach (str_split($bytes) as $char) {
            $bits .= str_pad(decbin(ord($char)), 8, '0', STR_PAD_LEFT);
        }
        $out = '';
        foreach (str_split($bits, 5) as $chunk) {
            $out .= self::ALPHABET[bindec(str_pad($chunk, 5, '0'))];
        }
        return $out;
    }

    public static function base32Decode(string $text): string
    {
        $text = strtoupper((string) preg_replace('/[\s=-]+/', '', $text));
        if ($text === '' || strspn($text, self::ALPHABET) !== strlen($text)) {
            return '';
        }
        $bits = '';
        foreach (str_split($text) as $char) {
            $bits .= str_pad(decbin((int) strpos(self::ALPHABET, $char)), 5, '0', STR_PAD_LEFT);
        }
        $out = '';
        foreach (str_split($bits, 8) as $chunk) {
            if (strlen($chunk) === 8) {
                $out .= chr(bindec($chunk));
            }
        }
        return $out;
    }
}
