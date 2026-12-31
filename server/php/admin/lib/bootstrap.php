<?php
declare(strict_types=1);

/**
 * Shared bootstrap: config, error handling, tiny helpers.
 * No Composer, no framework — plain PHP 8.1+ so it runs on Hostinger shared hosting.
 */

final class ApiError extends RuntimeException
{
    /** @param array<string,mixed> $extra */
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly array $extra = []
    ) {
        parent::__construct($message);
    }
}

/** The folder the site keeps its private files in: next to public_html, never inside it (same rule as api/index.php). */
function cc_data_dir(): string
{
    $env = getenv('CC_DATA_DIR');
    return is_string($env) && $env !== '' ? $env : dirname((string) realpath((string) ($_SERVER['DOCUMENT_ROOT'] ?? ''))) . '/cc-data';
}

/** Everything that belongs to the admin: database, uploads, backups, optional config.php. Created on first use. */
function cc_root(): string
{
    static $dir = null;
    if ($dir === null) {
        $path = cc_data_dir() . '/admin';
        if (!is_dir($path) && !@mkdir($path, 0700, true) && !is_dir($path)) {
            error_log('CC admin: cannot create ' . $path);
            throw new ApiError(503, 'storage', 'تعذر إنشاء مجلد بيانات اللوحة على السيرفر. راجع صلاحيات مجلد cc-data.');
        }
        $dir = $path;
    }
    return $dir;
}

/**
 * Works with no configuration at all. Anything can be overridden from cc-data/admin/config.php (a file that returns an
 * array): 'google' => [client_id, client_secret], 'require_2fa' => true, 'max_upload_bytes', 'trust_forwarded_for'.
 * @return array<string,mixed>
 */
function cc_config(): array
{
    static $config = null;
    if ($config === null) {
        $config = ['site_url' => 'https://codeandcanvas.net', 'inbox' => 'info@codeandcanvas.net, contact@codeandcanvas.net', 'sender' => 'website@codeandcanvas.net'];
        $file = cc_root() . '/config.php';
        if (is_file($file)) {
            $loaded = require $file;
            if (!is_array($loaded)) {
                throw new ApiError(503, 'not_configured', 'ملف config.php غير صالح.');
            }
            $config = $loaded + $config;
        }
    }
    return $config;
}

/** A random secret created once on the server; keys that protect stored tokens are derived from it. */
function cc_secret(): string
{
    $file = cc_root() . '/secret.key';
    $value = is_file($file) ? trim((string) file_get_contents($file)) : '';
    if (strlen($value) < 64) {
        $fh = @fopen($file, 'c+');
        if (!$fh || !flock($fh, LOCK_EX)) {
            throw new ApiError(503, 'storage', 'تعذر حفظ مفتاح التشفير على السيرفر.');
        }
        $value = trim((string) stream_get_contents($fh));
        if (strlen($value) < 64) {
            $value = bin2hex(random_bytes(32));
            ftruncate($fh, 0);
            rewind($fh);
            fwrite($fh, $value);
            fflush($fh);
            @chmod($file, 0600);
        }
        flock($fh, LOCK_UN);
        fclose($fh);
    }
    return $value;
}

function cc_cfg(string $key, mixed $default = null): mixed
{
    $config = cc_config();
    return array_key_exists($key, $config) ? $config[$key] : $default;
}

/** @return array{collections: array<string,array<string,mixed>>, globals: array<string,array<string,mixed>>} */
function cc_schema(): array
{
    static $schema = null;
    if ($schema === null) {
        $schema = require __DIR__ . '/../schema/collections.php';
    }
    return $schema;
}

function cc_now(): string
{
    return gmdate('Y-m-d H:i:s');
}

function cc_iso(?string $sqlUtc): ?string
{
    if ($sqlUtc === null || $sqlUtc === '') {
        return null;
    }
    return str_replace(' ', 'T', $sqlUtc) . 'Z';
}

function cc_json(mixed $value): string
{
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function cc_is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    return (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function cc_client_ip(): string
{
    if (cc_cfg('trust_forwarded_for', false)) {
        $forwarded = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
        if ($forwarded !== '') {
            $first = trim(explode(',', $forwarded)[0]);
            if (filter_var($first, FILTER_VALIDATE_IP)) {
                return $first;
            }
        }
    }
    return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

function cc_random_hex(int $bytes): string
{
    return bin2hex(random_bytes($bytes));
}

error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
date_default_timezone_set('UTC');
mb_internal_encoding('UTF-8');
