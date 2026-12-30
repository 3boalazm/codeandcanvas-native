<?php
declare(strict_types=1);

final class Users
{
    private const ROLES = ['admin' => 'مدير', 'editor' => 'محرر'];

    /** @return list<array<string,mixed>> */
    public static function list(): array
    {
        $rows = Db::all('SELECT id, email, name, role, last_login_at, created_at FROM users ORDER BY id ASC');
        $withTwoFactor = array_flip(TwoFactor::enabledIds());
        return array_map(static fn (array $row): array => self::shape($row) + ['twoFactor' => isset($withTwoFactor[(int) $row['id']])], $rows);
    }

    /** @param array<string,mixed> $row @return array<string,mixed> */
    private static function shape(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'email' => $row['email'],
            'name' => $row['name'],
            'role' => $row['role'],
            'lastLoginAt' => cc_iso($row['last_login_at'] ?? null),
            'createdAt' => cc_iso((string) $row['created_at']),
        ];
    }

    public static function count(): int
    {
        return (int) Db::value('SELECT COUNT(*) FROM users');
    }

    /** @param array<string,mixed> $input @param array<string,mixed> $actor @return array<string,mixed> */
    public static function save(?int $id, array $input, array $actor): array
    {
        $errors = [];
        $existing = null;
        if ($id !== null) {
            $existing = Db::one('SELECT * FROM users WHERE id = ?', [$id]);
            if ($existing === null) {
                Http::fail(404, 'not_found', 'المستخدم غير موجود.');
            }
        }

        $email = strtolower(trim((string) ($input['email'] ?? ($existing['email'] ?? ''))));
        if ($email === '' || mb_strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'بريد إلكتروني غير صالح.';
        } else {
            $dup = Db::value('SELECT id FROM users WHERE email = ?', [$email]);
            if ($dup !== null && (int) $dup !== $id) {
                $errors['email'] = 'هذا البريد مسجل بالفعل.';
            }
        }
        $name = trim((string) ($input['name'] ?? ($existing['name'] ?? '')));
        if (mb_strlen($name) > 120) {
            $errors['name'] = 'الاسم طويل جدًا.';
        }
        $role = (string) ($input['role'] ?? ($existing['role'] ?? 'editor'));
        if (!isset(self::ROLES[$role])) {
            $errors['role'] = 'صلاحية غير صالحة.';
        }
        $password = (string) ($input['password'] ?? '');
        if ($id === null && $password === '') {
            $errors['password'] = 'كلمة المرور مطلوبة.';
        } elseif ($password !== '') {
            $problems = Auth::passwordProblems($password);
            if ($problems !== []) {
                $errors['password'] = $problems[0];
            }
        }
        if ($existing !== null && $existing['role'] === 'admin' && $role !== 'admin' && self::adminCount() <= 1) {
            $errors['role'] = 'لا يمكن إزالة صلاحية آخر مدير.';
        }
        if ($errors !== []) {
            Http::fail(422, 'validation', 'راجع الحقول المطلوبة.', ['errors' => $errors]);
        }

        $now = cc_now();
        if ($id === null) {
            Db::run(
                'INSERT INTO users (email, name, password_hash, role, failed_attempts, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
                [$email, $name, Auth::hash($password), $role, $now, $now]
            );
            $id = Db::lastId();
        } else {
            Db::run('UPDATE users SET email = ?, name = ?, role = ?, updated_at = ? WHERE id = ?', [$email, $name, $role, $now, $id]);
            if ($password !== '') {
                Db::run('UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?', [Auth::hash($password), $id]);
            }
        }
        Audit::log((int) $actor['id'], 'save-user', 'users', $id);
        $row = Db::one('SELECT id, email, name, role, last_login_at, created_at FROM users WHERE id = ?', [$id]);
        return self::shape($row ?? []);
    }

    /** @param array<string,mixed> $actor */
    public static function delete(int $id, array $actor): void
    {
        $row = Db::one('SELECT id, role FROM users WHERE id = ?', [$id]);
        if ($row === null) {
            Http::fail(404, 'not_found', 'المستخدم غير موجود.');
        }
        if ($id === (int) $actor['id']) {
            Http::fail(422, 'validation', 'لا يمكنك حذف حسابك الحالي.');
        }
        if ($row['role'] === 'admin' && self::adminCount() <= 1) {
            Http::fail(422, 'validation', 'لا يمكن حذف آخر مدير.');
        }
        Db::run('DELETE FROM users WHERE id = ?', [$id]);
        TwoFactor::forget($id);
        Audit::log((int) $actor['id'], 'delete-user', 'users', $id);
    }

    private static function adminCount(): int
    {
        return (int) Db::value("SELECT COUNT(*) FROM users WHERE role = 'admin'");
    }

    /* ───────────── first admin ─────────────
       Nothing about it lives in the repository (it is public). While there is no account, anyone may ask for a setup code,
       but the code only goes where the owner can read it: the studio inbox and a file outside the public folder. */

    private const SETUP_FILE = '/setup-code.txt';
    private const SETUP_SECONDS = 3600;

    /** @return array{sent:bool} */
    public static function requestSetup(): array
    {
        self::requireNoUsers();
        if (!RateLimit::hit('setup-request', 3, 3600)) {
            Http::fail(429, 'rate_limited', 'الكود اتبعت كذا مرة. استخدم آخر كود وصلك أو حاول بعد ساعة.');
        }
        $file = cc_root() . self::SETUP_FILE;
        $code = self::setupCode();
        if ($code === null) {
            $code = implode('-', str_split(strtoupper(cc_random_hex(12)), 6));
            if (@file_put_contents($file, $code . "\n", LOCK_EX) === false) {
                Http::fail(503, 'storage', 'تعذر حفظ كود الإعداد على السيرفر.');
            }
            @chmod($file, 0600);
        }
        $body = "كود إنشاء حساب المدير في لوحة تحكم Code & Canvas:\n\n{$code}\n\nصالح لمدة ساعة، وبيشتغل مرة واحدة.\nلو ما طلبتوش، تجاهل الرسالة.\n";
        $sender = (string) cc_cfg('sender');
        $sent = @mail((string) cc_cfg('inbox'), mb_encode_mimeheader('كود إعداد لوحة التحكم', 'UTF-8', 'B', "\r\n"), chunk_split(base64_encode($body)), [
            'From' => 'Code & Canvas website <' . $sender . '>', 'MIME-Version' => '1.0',
            'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64',
        ], '-f' . $sender);
        return ['sent' => $sent];
    }

    private static function setupCode(): ?string
    {
        $file = cc_root() . self::SETUP_FILE;
        clearstatcache(true, $file);
        if (!is_file($file) || time() - (int) filemtime($file) > self::SETUP_SECONDS) {
            return null;
        }
        $code = trim((string) file_get_contents($file));
        return strlen($code) >= 20 ? $code : null;
    }

    private static function requireNoUsers(): void
    {
        if (self::count() > 0) {
            Http::fail(409, 'already_setup', 'فيه حساب مدير بالفعل. سجّل الدخول.');
        }
    }

    /** @param array<string,mixed> $input @return array<string,mixed> */
    public static function setup(array $input): array
    {
        self::requireNoUsers();
        if (!RateLimit::hit('setup-ip:' . cc_client_ip(), 10, 600)) {
            Http::fail(429, 'rate_limited', 'محاولات كثيرة. انتظر قليلًا.');
        }
        $code = self::setupCode();
        $given = strtoupper(trim(is_string($input['token'] ?? null) ? $input['token'] : ''));
        if ($code === null || !hash_equals($code, $given)) {
            Http::fail(403, 'bad_token', 'الكود غير صحيح أو انتهت صلاحيته. اطلب كود جديد.');
        }
        $user = self::save(null, [
            'email' => $input['email'] ?? '',
            'name' => $input['name'] ?? '',
            'password' => $input['password'] ?? '',
            'role' => 'admin',
        ], ['id' => 0]);
        @unlink(cc_root() . self::SETUP_FILE);
        return $user;
    }
}
