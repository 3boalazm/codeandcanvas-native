<?php
declare(strict_types=1);

/** One SQLite file outside the public folder. The tables create themselves on first use, so there is nothing to import. */
final class Db
{
    private const SCHEMA_VERSION = 1;
    private static ?PDO $pdo = null;

    public static function path(): string
    {
        return cc_root() . '/admin.sqlite';
    }

    public static function pdo(): PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }
        if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) {
            throw new ApiError(503, 'no_sqlite', 'إضافة pdo_sqlite مش مفعّلة على الاستضافة. فعّلها من hPanel ثم PHP Configuration ثم Extensions.');
        }
        try {
            $pdo = new PDO('sqlite:' . self::path());
            $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
            $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
            $pdo->exec('PRAGMA busy_timeout = 5000');
            $pdo->exec('PRAGMA foreign_keys = ON');
            $pdo->exec('PRAGMA secure_delete = ON'); // deleted personal data is overwritten, not just unlinked
            self::$pdo = $pdo;
            if ((int) $pdo->query('PRAGMA user_version')->fetchColumn() < self::SCHEMA_VERSION) {
                self::install($pdo);
            }
        } catch (PDOException $e) {
            self::$pdo = null;
            error_log('CC admin DB open failed: ' . $e->getMessage());
            throw new ApiError(503, 'db_unavailable', 'تعذر فتح قاعدة البيانات على السيرفر.');
        }
        return $pdo;
    }

    private static function install(PDO $pdo): void
    {
        $pdo->exec('BEGIN IMMEDIATE');
        try {
            if ((int) $pdo->query('PRAGMA user_version')->fetchColumn() < self::SCHEMA_VERSION) { // another request may have won the race
                foreach ([
                    "CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL,
                        role TEXT NOT NULL DEFAULT 'editor', failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT NULL, last_login_at TEXT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
                    // every record of every collection; title and status are copied out of the JSON so lists filter and sort on indexes
                    "CREATE TABLE documents (id INTEGER PRIMARY KEY AUTOINCREMENT, collection TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '',
                        data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
                    'CREATE INDEX idx_documents_status ON documents (collection, status)',
                    'CREATE INDEX idx_documents_updated ON documents (collection, updated_at)',
                    'CREATE INDEX idx_documents_created ON documents (collection, created_at)',
                    'CREATE TABLE doc_keys (collection TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, doc_id INTEGER NOT NULL, PRIMARY KEY (collection, field, value))',
                    'CREATE INDEX idx_doc_keys_doc ON doc_keys (doc_id)',
                    'CREATE TABLE globals (k TEXT NOT NULL PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)',
                    'CREATE TABLE rate_limits (bucket TEXT NOT NULL, window_start INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (bucket, window_start))',
                    "CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NULL, action TEXT NOT NULL, collection TEXT NULL, doc_id INTEGER NULL, ip TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)",
                    'CREATE INDEX idx_audit_created ON audit_log (created_at)',
                ] as $sql) {
                    $pdo->exec($sql);
                }
                self::seedServices($pdo);
                $pdo->exec('PRAGMA user_version = ' . self::SCHEMA_VERSION);
            }
            $pdo->exec('COMMIT');
            @chmod(self::path(), 0600);
        } catch (Throwable $e) {
            $pdo->exec('ROLLBACK');
            throw $e;
        }
    }

    /** The studio's own catalogue (generated from scripts/lib/catalog.py), so leads and projects can point at a service from day one. */
    private static function seedServices(PDO $pdo): void
    {
        $services = json_decode((string) file_get_contents(__DIR__ . '/../schema/services.json'), true) ?: [];
        $doc = $pdo->prepare("INSERT INTO documents (collection, title, status, data, created_at, updated_at) VALUES ('services', ?, 'active', ?, ?, ?)");
        $key = $pdo->prepare("INSERT INTO doc_keys (collection, field, value, doc_id) VALUES ('services', 'code', ?, ?)");
        $now = cc_now();
        foreach ($services as $s) {
            $data = array_filter($s, static fn ($v): bool => $v !== '') + ['status' => 'active'];
            $doc->execute([implode(' · ', [$s['code'], $s['titleArabic'], $s['titleEnglish']]), cc_json($data), $now, $now]);
            $key->execute([$s['code'], (int) $pdo->lastInsertId()]);
        }
    }

    /** @param list<mixed> $params @return list<array<string,mixed>> */
    public static function all(string $sql, array $params = []): array
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /** @param list<mixed> $params @return array<string,mixed>|null */
    public static function one(string $sql, array $params = []): ?array
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        $row = $stmt->fetch();
        return $row === false ? null : $row;
    }

    /** @param list<mixed> $params */
    public static function value(string $sql, array $params = []): mixed
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        $value = $stmt->fetchColumn();
        return $value === false ? null : $value;
    }

    /** @param list<mixed> $params */
    public static function run(string $sql, array $params = []): int
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return $stmt->rowCount();
    }

    public static function lastId(): int
    {
        return (int) self::pdo()->lastInsertId();
    }

    /** Escape a user string for LIKE ... ESCAPE '!'. */
    public static function likeEscape(string $value): string
    {
        return str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value);
    }

    public static function isUniqueViolation(PDOException $e): bool
    {
        return (string) $e->getCode() === '23000' || (int) ($e->errorInfo[1] ?? 0) === 19;
    }

    /** A small server-side value kept in `globals` under a key no form can reach (they are not in the schema). */
    public static function setGlobal(string $key, array $data): void
    {
        self::run('INSERT INTO globals (k, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at', [$key, cc_json($data), cc_now()]);
    }

    /** @return array<string,mixed> */
    public static function getGlobal(string $key): array
    {
        $data = json_decode((string) (self::value('SELECT data FROM globals WHERE k = ?', [$key]) ?? ''), true);
        return is_array($data) ? $data : [];
    }
}
