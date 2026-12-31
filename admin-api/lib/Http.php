<?php
declare(strict_types=1);

final class Http
{
    private const MAX_BODY_BYTES = 2_000_000;

    public static function sendHeaders(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        header('X-Robots-Tag: noindex, nofollow');
        header('Referrer-Policy: same-origin');
    }

    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        echo cc_json($data);
        exit;
    }

    public static function fail(int $status, string $code, string $message, array $extra = []): never
    {
        throw new ApiError($status, $code, $message, $extra);
    }

    public static function method(): string
    {
        return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    }

    public static function requireMethod(string ...$allowed): void
    {
        if (!in_array(self::method(), $allowed, true)) {
            header('Allow: ' . implode(', ', $allowed));
            self::fail(405, 'method_not_allowed', 'الطريقة غير مسموحة.');
        }
    }

    /** @return array<string,mixed> */
    public static function body(): array
    {
        $raw = file_get_contents('php://input', false, null, 0, self::MAX_BODY_BYTES + 1);
        if ($raw === false || $raw === '') {
            return [];
        }
        if (strlen($raw) > self::MAX_BODY_BYTES) {
            self::fail(413, 'too_large', 'حجم الطلب كبير جدًا.');
        }
        try {
            $decoded = json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            self::fail(400, 'bad_json', 'صيغة الطلب غير صالحة.');
        }
        if (!is_array($decoded)) {
            self::fail(400, 'bad_json', 'صيغة الطلب غير صالحة.');
        }
        return $decoded;
    }

    public static function query(string $key, string $default = ''): string
    {
        $value = $_GET[$key] ?? $default;
        return is_string($value) ? $value : $default;
    }

    public static function queryInt(string $key, int $default, int $min, int $max): int
    {
        $raw = $_GET[$key] ?? null;
        if (!is_string($raw) || !preg_match('/^-?\d+$/', $raw)) {
            return $default;
        }
        return max($min, min($max, (int) $raw));
    }

    /** Same-origin guard for state-changing requests (defence in depth next to the CSRF token). */
    public static function requireSameOrigin(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin === '') {
            return;
        }
        $host = parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);
        $originHost = is_string($host) ? $host . ($port ? ':' . $port : '') : '';
        if (!hash_equals(strtolower((string) ($_SERVER['HTTP_HOST'] ?? '')), strtolower($originHost))) {
            self::fail(403, 'bad_origin', 'مصدر الطلب غير مسموح.');
        }
    }
}
