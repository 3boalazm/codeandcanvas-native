<?php
declare(strict_types=1);

/**
 * Document storage for every collection and the settings. One generic `documents` table (JSON payload + indexed
 * title/status) plus `doc_keys` for unique fields, so adding a field never
 * needs a migration.
 */
final class Store
{
    private const PAGE_SIZE = 20;

    /** @return array<string,mixed> */
    public static function collection(string $slug, bool $allowSpecial = false): array
    {
        $collections = cc_schema()['collections'];
        if (!isset($collections[$slug]) || (!$allowSpecial && !empty($collections[$slug]['special']))) {
            Http::fail(404, 'unknown_collection', 'القسم غير موجود.');
        }
        return $collections[$slug];
    }

    /** @return array<string,mixed> */
    public static function globalConfig(string $key): array
    {
        $globals = cc_schema()['globals'];
        if (!isset($globals[$key])) {
            Http::fail(404, 'unknown_global', 'الصفحة غير موجودة.');
        }
        return $globals[$key];
    }

    public static function exists(string $collection, int $id): bool
    {
        return Db::value('SELECT 1 FROM documents WHERE id = ? AND collection = ?', [$id, $collection]) !== null;
    }

    /** @param array<string,mixed> $cfg @param array<string,mixed> $data */
    public static function titleOf(array $cfg, array $data, int $id): string
    {
        if (isset($cfg['titleTemplate'])) {
            // e.g. "{code} · {name} · {phone}" so the list search finds a lead by any of them
            $parts = [];
            foreach (explode(' · ', (string) $cfg['titleTemplate']) as $piece) {
                $v = $data[trim($piece, '{}')] ?? null;
                if (is_scalar($v) && trim((string) $v) !== '') {
                    $parts[] = trim((string) $v);
                }
            }
            $title = implode(' · ', $parts);
            return $title === '' ? '#' . $id : mb_substr($title, 0, 255);
        }
        $value = $data[(string) $cfg['titleField']] ?? null;
        $title = is_scalar($value) ? trim((string) $value) : '';
        if ($title === '') {
            $title = '#' . $id;
        }
        return mb_substr($title, 0, 255);
    }

    /** @param array<string,mixed> $row @return array<string,mixed> */
    public static function shape(array $row): array
    {
        $data = json_decode((string) $row['data'], true);
        return [
            'id' => (int) $row['id'],
            'collection' => $row['collection'],
            'title' => $row['title'],
            'status' => $row['status'] === '' ? null : $row['status'],
            'data' => is_array($data) ? $data : [],
            'createdAt' => cc_iso((string) $row['created_at']),
            'updatedAt' => cc_iso((string) $row['updated_at']),
        ];
    }

    /** @return array<string,mixed>|null */
    /** Internal cross-module raw row access (commerce workflows); API responses still go through get()/shape(). */
    public static function row(string $collection, int $id): ?array
    {
        return Db::one('SELECT * FROM documents WHERE id = ? AND collection = ?', [$id, $collection]);
    }

    /** @return array<string,mixed> */
    public static function get(string $slug, int $id): array
    {
        self::collection($slug);
        $row = self::row($slug, $id);
        if ($row === null) {
            Http::fail(404, 'not_found', 'العنصر غير موجود.');
        }
        return self::shape($row);
    }

    /**
     * @param array<string,string> $filters
     * @return array<string,mixed>
     */
    public static function list(string $slug, int $page, string $q, string $status, string $sort): array
    {
        $cfg = self::collection($slug);
        $where = ['collection = ?'];
        $params = [$slug];
        if ($status !== '') {
            $where[] = 'status = ?';
            $params[] = $status;
        }
        if ($q !== '') {
            $like = '%' . Db::likeEscape(mb_substr($q, 0, 100)) . '%';
            $where[] = "title LIKE ? ESCAPE '!'";
            $params[] = $like;
        }
        $whereSql = implode(' AND ', $where);
        $order = match ($sort) {
            'created' => 'created_at DESC, id DESC',
            'oldest' => 'created_at ASC, id ASC',
            'title' => 'title ASC, id ASC',
            default => 'updated_at DESC, id DESC',
        };
        $total = (int) Db::value("SELECT COUNT(*) FROM documents WHERE {$whereSql}", $params);
        $pages = max(1, (int) ceil($total / self::PAGE_SIZE));
        $page = max(1, min($page, $pages));
        $offset = ($page - 1) * self::PAGE_SIZE;
        $size = self::PAGE_SIZE;
        $rows = Db::all("SELECT * FROM documents WHERE {$whereSql} ORDER BY {$order} LIMIT {$size} OFFSET {$offset}", $params);
        $docs = array_map([self::class, 'shape'], $rows);
        if ($slug === 'leads') {
            $docs = Leads::presentAll($docs);
        }

        return [
            'docs' => $docs,
            'total' => $total,
            'page' => $page,
            'pages' => $pages,
            'relations' => self::relations($cfg, $docs),
        ];
    }

    /**
     * Titles for relationship/upload columns so the list can show names, not ids.
     * @param array<string,mixed> $cfg @param list<array<string,mixed>> $docs
     * @return array<string,array<string,string>>
     */
    private static function relations(array $cfg, array $docs): array
    {
        $byTarget = [];
        foreach ($cfg['fields'] as $field) {
            if (in_array($field['type'], ['relationship', 'upload'], true) && in_array($field['name'], $cfg['columns'], true)) {
                foreach ($docs as $doc) {
                    $id = $doc['data'][$field['name']] ?? null;
                    if (is_int($id)) {
                        $byTarget[$field['to']][$id] = true;
                    }
                }
            }
        }
        $out = [];
        foreach ($byTarget as $target => $ids) {
            $ids = array_keys($ids);
            $marks = implode(',', array_fill(0, count($ids), '?'));
            foreach (Db::all("SELECT id, title FROM documents WHERE collection = ? AND id IN ({$marks})", [$target, ...$ids]) as $row) {
                $out[$target][(string) $row['id']] = $row['title'];
            }
        }
        return $out;
    }

    /** @return list<array<string,mixed>> */
    public static function options(string $slug): array
    {
        self::collection($slug);
        $rows = Db::all('SELECT id, title, status, data FROM documents WHERE collection = ? ORDER BY title ASC, id ASC LIMIT 1000', [$slug]);
        $out = [];
        foreach ($rows as $row) {
            $item = ['id' => (int) $row['id'], 'title' => $row['title'], 'status' => $row['status'] === '' ? null : $row['status']];
            if ($slug === 'media') {
                $data = json_decode((string) $row['data'], true);
                $item['path'] = is_array($data) ? ($data['path'] ?? null) : null;
                $item['mime'] = is_array($data) ? ($data['mime'] ?? null) : null;
            }
            $out[] = $item;
        }
        return $out;
    }

    /** @param array<string,mixed> $input @param array<string,mixed> $user @return array<string,mixed> */
    public static function save(string $slug, ?int $id, array $input, array $user): array
    {
        if ($slug === 'leads') {
            if ($id !== null) {
                Http::fail(403, 'use_actions', 'الطلبات بتتغيّر من أزرار الإجراءات عشان السجل يفضل كامل.');
            }
            return Leads::create($input, $user);
        }
        $cfg = self::collection($slug);
        $existingRow = null;
        $existing = [];
        if ($id !== null) {
            $existingRow = self::row($slug, $id);
            if ($existingRow === null) {
                Http::fail(404, 'not_found', 'العنصر غير موجود.');
            }
            $decoded = json_decode((string) $existingRow['data'], true);
            $existing = is_array($decoded) ? $decoded : [];
        }

        $errors = [];
        $data = Validator::run($cfg['fields'], $input, $existing, '', $errors, $id === null);
        $keys = self::uniqueKeys($cfg, $data);
        self::checkUnique($slug, $keys, $id, $errors);
        if ($errors !== []) {
            Http::fail(422, 'validation', 'راجع الحقول المطلوبة.', ['errors' => $errors]);
        }

        return self::persist($slug, $cfg, $id, $data, $keys, (int) $user['id'], $existingRow);
    }

    /**
     * Writes the document and its unique keys in one transaction.
     * @param array<string,mixed> $cfg @param array<string,mixed> $data @param array<string,string> $keys
     * @param array<string,mixed>|null $existingRow
     * @return array<string,mixed>
     */
    public static function persist(string $slug, array $cfg, ?int $id, array $data, array $keys, ?int $userId, ?array $existingRow, ?string $createdAt = null): array
    {
        $pdo = Db::pdo();
        $now = $createdAt ?? cc_now(); // imported form submissions keep the moment they were sent
        $status = isset($cfg['fields']) && self::hasField($cfg, 'status') ? (string) ($data['status'] ?? '') : '';
        $pdo->beginTransaction();
        try {
            if ($id === null) {
                Db::run(
                    'INSERT INTO documents (collection, title, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
                    [$slug, '', $status, '{}', $now, $now]
                );
                $newId = Db::lastId();
                $title = self::titleOf($cfg, $data, $newId);
                Db::run('UPDATE documents SET title = ?, data = ? WHERE id = ?', [$title, cc_json($data), $newId]);
                $docId = $newId;
            } else {
                $docId = $id;
                $title = self::titleOf($cfg, $data, $docId);
                Db::run(
                    'UPDATE documents SET title = ?, status = ?, data = ?, updated_at = ? WHERE id = ?',
                    [$title, $status, cc_json($data), $now, $docId]
                );
                Db::run('DELETE FROM doc_keys WHERE doc_id = ?', [$docId]);
            }
            foreach ($keys as $field => $value) {
                Db::run('INSERT INTO doc_keys (collection, field, value, doc_id) VALUES (?, ?, ?, ?)', [$slug, $field, $value, $docId]);
            }
            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            if (Db::isUniqueViolation($e)) {
                $first = array_key_first($keys) ?? '';
                Http::fail(422, 'validation', 'القيمة مستخدمة بالفعل.', ['errors' => [$first => 'هذه القيمة مستخدمة بالفعل.']]);
            }
            throw $e;
        }
        if ($userId !== null) {
            Audit::log($userId, $id === null ? 'create' : 'update', $slug, $docId);
        }
        $row = self::row($slug, $docId);
        return self::shape($row ?? []);
    }

    /** @param array<string,mixed> $cfg */
    private static function hasField(array $cfg, string $name): bool
    {
        foreach ($cfg['fields'] as $field) {
            if (($field['name'] ?? null) === $name) {
                return true;
            }
        }
        return false;
    }

    /** @param array<string,mixed> $cfg @param array<string,mixed> $data @return array<string,string> */
    private static function uniqueKeys(array $cfg, array $data): array
    {
        $keys = [];
        foreach ($cfg['fields'] as $field) {
            if (empty($field['unique'])) {
                continue;
            }
            $value = $data[$field['name']] ?? null;
            if (is_scalar($value) && (string) $value !== '') {
                $keys[(string) $field['name']] = mb_substr((string) $value, 0, 190);
            }
        }
        return $keys;
    }

    /** @param array<string,string> $keys @param array<string,string> $errors */
    private static function checkUnique(string $slug, array $keys, ?int $id, array &$errors): void
    {
        foreach ($keys as $field => $value) {
            $owner = Db::value('SELECT doc_id FROM doc_keys WHERE collection = ? AND field = ? AND value = ?', [$slug, $field, $value]);
            if ($owner !== null && (int) $owner !== $id && !isset($errors[$field])) {
                $errors[$field] = 'هذه القيمة مستخدمة بالفعل.';
            }
        }
    }

    public static function delete(string $slug, int $id, array $user): void
    {
        self::collection($slug);
        $row = self::row($slug, $id);
        if ($row === null) {
            Http::fail(404, 'not_found', 'العنصر غير موجود.');
        }
        $data = json_decode((string) $row['data'], true);
        if (is_array($data) && isset($data['siteId'])) {
            Leads::erase((string) $data['siteId']); // first, so a failure here leaves the record visible
        }
        if ($slug === 'media' && is_array($data) && isset($data['path'])) {
            Upload::removeFile((string) $data['path']);
        }
        $pdo = Db::pdo();
        $pdo->beginTransaction();
        try {
            Db::run('DELETE FROM doc_keys WHERE doc_id = ?', [$id]);
            Db::run('DELETE FROM documents WHERE id = ?', [$id]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        Audit::log((int) $user['id'], 'delete', $slug, $id);
    }

    /** Creates a media document for an already-stored file. @param array<string,mixed> $data @return array<string,mixed> */
    public static function createMedia(array $data, int $userId): array
    {
        $cfg = self::collection('media');
        $keys = [];
        return self::persist('media', $cfg, null, $data, $keys, $userId, null);
    }

    /* ───────────── globals ───────────── */

    /** @return array<string,mixed> */
    public static function getGlobal(string $key): array
    {
        self::globalConfig($key);
        $row = Db::one('SELECT data, updated_at FROM globals WHERE k = ?', [$key]);
        if ($row === null) {
            return ['key' => $key, 'data' => (object) [], 'updatedAt' => null];
        }
        $data = json_decode((string) $row['data'], true);
        return ['key' => $key, 'data' => is_array($data) ? $data : (object) [], 'updatedAt' => cc_iso((string) $row['updated_at'])];
    }

    /** @param array<string,mixed> $input @param array<string,mixed> $user @return array<string,mixed> */
    public static function saveGlobal(string $key, array $input, array $user): array
    {
        $cfg = self::globalConfig($key);
        $row = Db::one('SELECT data FROM globals WHERE k = ?', [$key]);
        $existing = [];
        if ($row !== null) {
            $decoded = json_decode((string) $row['data'], true);
            $existing = is_array($decoded) ? $decoded : [];
        }
        $errors = [];
        $data = Validator::run($cfg['fields'], $input, $existing, '', $errors, $row === null);
        if ($errors !== []) {
            Http::fail(422, 'validation', 'راجع الحقول المطلوبة.', ['errors' => $errors]);
        }
        $now = cc_now();
        if ($row === null) {
            Db::run('INSERT INTO globals (k, data, updated_at) VALUES (?, ?, ?)', [$key, cc_json($data), $now]);
        } else {
            Db::run('UPDATE globals SET data = ?, updated_at = ? WHERE k = ?', [cc_json($data), $now, $key]);
        }
        Audit::log((int) $user['id'], 'update-global', $key, null);
        return self::getGlobal($key);
    }

    /* ───────────── dashboard ───────────── */

    /** @param array<string,mixed> $user @return array<string,mixed> */
    public static function dashboard(array $user): array
    {
        $isAdmin = ($user['role'] ?? '') === 'admin';
        $counts = [];
        Leads::sync();
        Leads::dailyUpkeep();
        foreach (Db::all('SELECT collection, status, COUNT(*) AS c FROM documents GROUP BY collection, status') as $row) {
            $slug = (string) $row['collection'];
            if (!$isAdmin && !empty(cc_schema()['collections'][$slug]['adminOnly'])) {
                continue; // editors never see lead or project counts
            }
            $counts[$slug]['total'] = ($counts[$slug]['total'] ?? 0) + (int) $row['c'];
            $counts[$slug]['status'][(string) $row['status']] = (int) $row['c'];
        }
        $counts['users'] = ['total' => (int) Db::value('SELECT COUNT(*) FROM users')];

        $recent = [];
        foreach (Db::all(
            "SELECT id, collection, title, status, updated_at FROM documents
             WHERE collection IN ('posts','services') ORDER BY updated_at DESC, id DESC LIMIT 8"
        ) as $row) {
            $recent[] = [
                'id' => (int) $row['id'], 'collection' => $row['collection'], 'title' => $row['title'],
                'status' => $row['status'], 'updatedAt' => cc_iso((string) $row['updated_at']),
            ];
        }

        $payload = [
            'counts' => $counts,
            'recent' => $recent,
            'insights' => Insights::build($user),
            // flags only (no network call): the tile fetches its numbers separately so Google can never slow the dashboard down
            'google' => $isAdmin ? ['visible' => true] + Google::flags() : ['visible' => false, 'configured' => false, 'connected' => false],
        ];
        // PHP version is a server detail. Admins only; the key is absent for everyone else.
        if ($isAdmin) {
            $payload['system'] = [
                'php' => PHP_VERSION,
                'db' => 'sqlite',
            ];
        }
        return $payload;
    }

    /** Admin-only collections/globals (leads, projects, clients, settings) are invisible to editors. @param array<string,mixed> $user */
    public static function requireAccess(string $slug, array $user, bool $global = false): void
    {
        $schema = cc_schema();
        $cfg = $global ? ($schema['globals'][$slug] ?? []) : ($schema['collections'][$slug] ?? []);
        if (!empty($cfg['adminOnly']) && ($user['role'] ?? '') !== 'admin') {
            Http::fail(403, 'forbidden', 'هذا القسم للمديرين فقط.');
        }
    }
}
