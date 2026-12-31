<?php
declare(strict_types=1);

/**
 * Leads: what the website's forms collected (cc-data/leads-YYYY-MM.jsonl, written by api/index.php) plus the ones the
 * team types in, and the stages they move through. A lead only changes stage through action(), so the history and the
 * dates the dashboard measures (first reply, won) are always written.
 *
 * The JSONL files stay the public form's own record. This side reads them and copies new lines in; the only time it
 * writes to them is to erase a person's line when the lead is deleted here.
 */
final class Leads
{
    public const RETENTION_MONTHS = 24; // promised in /privacy-policy/
    private const OPEN = ['new', 'qualified', 'proposal'];
    private const KIND = ['contact' => 'leads', 'newsletter' => 'subscribers', 'career' => 'applications'];

    /* ───────────── import ───────────── */

    /** Copies form submissions that are not here yet. Cheap when nothing changed: one stat() per monthly file. */
    public static function sync(): void
    {
        $files = glob(cc_data_dir() . '/leads-*.jsonl') ?: [];
        $seen = Db::getGlobal('leads-sync');
        $next = [];
        foreach ($files as $file) {
            clearstatcache(true, $file);
            $name = basename($file);
            $mark = filesize($file) . ':' . filemtime($file);
            if (($seen[$name] ?? '') !== $mark) {
                try {
                    self::importFile($file);
                } catch (Throwable $e) {
                    error_log('CC admin lead import failed: ' . $e->getMessage());
                    $mark = ''; // try again on the next request
                }
            }
            $next[$name] = $mark;
        }
        if ($next !== $seen) {
            Db::setGlobal('leads-sync', $next);
        }
    }

    private static function importFile(string $file): void
    {
        $fh = fopen($file, 'r');
        if (!$fh || !flock($fh, LOCK_SH)) {
            throw new RuntimeException('cannot read ' . basename($file));
        }
        $lines = [];
        while (($line = fgets($fh)) !== false) {
            $row = json_decode($line, true);
            if (is_array($row) && isset(self::KIND[$row['kind'] ?? '']) && is_string($row['id'] ?? null) && $row['id'] !== '') {
                $lines[] = $row;
            }
        }
        flock($fh, LOCK_UN);
        fclose($fh);
        if ($lines === []) {
            return;
        }
        $known = array_flip(array_column(Db::all("SELECT value FROM doc_keys WHERE field = 'siteId'"), 'value'));
        foreach ($lines as $row) {
            if (!isset($known[$row['id']])) {
                self::importRow($row);
            }
        }
    }

    /** @param array<string,mixed> $row */
    private static function importRow(array $row): void
    {
        $at = strtotime((string) ($row['createdAt'] ?? '')) ?: time();
        if ($at < self::retentionLimit()) {
            return;
        }
        $slug = self::KIND[$row['kind']];
        $text = static fn (string $k, int $max): string => mb_substr(trim(is_string($row[$k] ?? null) ? $row[$k] : ''), 0, $max);
        $data = [
            'siteId' => $text('id', 190), 'name' => $text('name', 160), 'email' => $text('email', 190), 'phone' => $text('phone', 60),
            'message' => $text('message', 4000), 'lang' => ($row['lang'] ?? '') === 'en' ? 'en' : 'ar',
        ];
        $extra = '';
        foreach ((array) ($row['extra'] ?? []) as $label => $value) {
            if (is_string($value) && $value !== '') {
                $extra .= str_replace('_', ' ', (string) $label) . ': ' . $value . "\n";
            }
        }
        if ($slug === 'subscribers') {
            unset($data['message'], $data['phone']);
            $data['status'] = 'active';
        } elseif ($slug === 'applications') {
            $data += ['details' => mb_substr(trim($extra), 0, 14000), 'status' => 'new'];
        } else {
            $inquiry = $text('inquiry', 200);
            $data += [
                'code' => self::newCode($at), 'organization' => $text('organization', 200), 'inquiry' => $inquiry,
                'page' => $text('page', 80), 'source' => 'site', 'status' => 'new', 'extra' => mb_substr(trim($extra), 0, 6000),
                'history' => [['action' => 'created', 'at' => gmdate('Y-m-d\TH:i:s\Z', $at), 'by' => 'site']],
            ];
            if (preg_match('/^([A-Z]{2}-\d{2})\b/', $inquiry, $m)) {
                $service = Db::value("SELECT doc_id FROM doc_keys WHERE collection = 'services' AND field = 'code' AND value = ?", [$m[1]]);
                if ($service !== null) {
                    $data['service'] = (int) $service;
                }
            }
        }
        $data = array_filter($data, static fn ($v): bool => $v !== '');
        $keys = ['siteId' => $data['siteId']] + (isset($data['code']) ? ['code' => $data['code']] : []);
        try {
            Store::persist($slug, Store::collection($slug), null, $data, $keys, null, null, gmdate('Y-m-d H:i:s', $at));
        } catch (ApiError $e) {
            if ($e->status !== 422) {
                throw $e;
            } // another request imported the same line a moment ago
        }
    }

    private static function newCode(?int $at = null): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $suffix = '';
        for ($i = 0; $i < 5; $i++) {
            $suffix .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        return 'CC-' . gmdate('ymd', $at ?? time()) . '-' . $suffix;
    }

    /* ───────────── erasure and retention ───────────── */

    private static function retentionLimit(): int
    {
        return (int) strtotime('-' . self::RETENTION_MONTHS . ' months');
    }

    /** Removes one submission from the form's own files and remembers its id, so it is never copied in again. */
    public static function erase(string $siteId): void
    {
        foreach (glob(cc_data_dir() . '/leads-*.jsonl') ?: [] as $file) {
            // Same handle for read and write: a form submission waiting for this lock then appends to the rewritten file.
            $fh = @fopen($file, 'c+');
            if (!$fh || !flock($fh, LOCK_EX)) {
                throw new ApiError(503, 'storage', 'تعذر حذف السجل من ملف الموقع. حاول مرة أخرى.');
            }
            $keep = '';
            $found = false;
            while (($line = fgets($fh)) !== false) {
                $row = json_decode($line, true);
                if (is_array($row) && ($row['id'] ?? null) === $siteId) {
                    $found = true;
                } else {
                    $keep .= $line;
                }
            }
            if ($found) {
                rewind($fh);
                if (fwrite($fh, $keep) !== strlen($keep) || !ftruncate($fh, strlen($keep)) || !fflush($fh)) {
                    throw new ApiError(503, 'storage', 'تعذر حذف السجل من ملف الموقع. حاول مرة أخرى.');
                }
            }
            flock($fh, LOCK_UN);
            fclose($fh);
        }
        Db::run("INSERT OR IGNORE INTO doc_keys (collection, field, value, doc_id) VALUES ('erased', 'siteId', ?, 0)", [$siteId]);
    }

    /** Once a day: drop inquiries with no activity for 24 months, then keep a week of database copies. */
    public static function dailyUpkeep(): void
    {
        $today = gmdate('Y-m-d');
        if ((Db::getGlobal('upkeep')['day'] ?? '') === $today) {
            return;
        }
        Db::setGlobal('upkeep', ['day' => $today]);
        $limit = gmdate('Y-m-d H:i:s', self::retentionLimit());
        foreach (Db::all("SELECT id FROM documents WHERE collection IN ('leads', 'subscribers', 'applications') AND updated_at < ?", [$limit]) as $row) {
            Db::run('DELETE FROM doc_keys WHERE doc_id = ?', [(int) $row['id']]);
            Db::run('DELETE FROM documents WHERE id = ?', [(int) $row['id']]);
        }
        $dir = cc_root() . '/backups';
        if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
            return;
        }
        $copy = "{$dir}/admin-{$today}.sqlite";
        if (!is_file($copy)) {
            Db::run('VACUUM INTO ?', [$copy]);
            @chmod($copy, 0600);
        }
        $old = glob("{$dir}/admin-*.sqlite") ?: [];
        sort($old);
        foreach (array_slice($old, 0, -7) as $file) {
            @unlink($file);
        }
    }

    /* ───────────── create and move ───────────── */

    /** @param array<string,mixed> $input @param array<string,mixed> $user @return array<string,mixed> */
    public static function create(array $input, array $user): array
    {
        $cfg = Store::collection('leads');
        $errors = [];
        $data = Validator::run($cfg['fields'], $input, [], '', $errors, true);
        if (!isset($errors['phone']) && !isset($data['phone']) && !isset($data['email'])) {
            $errors['phone'] = 'اكتب موبايل أو إيميل عشان نقدر نرد.';
        }
        if ($errors !== []) {
            Http::fail(422, 'validation', 'راجع الحقول المطلوبة.', ['errors' => $errors]);
        }
        $data['code'] = self::newCode();
        $data['status'] = 'new';
        $data['history'] = [['action' => 'created', 'at' => gmdate('Y-m-d\TH:i:s\Z'), 'by' => self::who($user)]];
        return self::present(Store::persist('leads', $cfg, null, $data, ['code' => $data['code']], (int) $user['id'], null));
    }

    /** @param array<string,mixed> $in @param array<string,mixed> $user @return array<string,mixed> */
    public static function action(int $id, array $in, array $user): array
    {
        $pdo = Db::pdo();
        $pdo->exec('BEGIN IMMEDIATE'); // read-check-write as one step, so two people cannot move the same lead at once
        try {
            $row = Store::row('leads', $id) ?? Http::fail(404, 'not_found', 'الطلب غير موجود.');
            $d = json_decode((string) $row['data'], true) ?: [];
            $from = (string) $row['status'];
            $action = is_string($in['action'] ?? null) ? $in['action'] : '';
            $note = mb_substr(trim(is_string($in['note'] ?? null) ? $in['note'] : ''), 0, 2000);
            $now = gmdate('Y-m-d\TH:i:s\Z');
            $need = static function (array $allowed) use ($from): void {
                if (!in_array($from, $allowed, true)) {
                    Http::fail(409, 'bad_transition', 'المرحلة الحالية للطلب ما بتسمحش بالإجراء ده. حدّث الصفحة.');
                }
            };
            switch ($action) {
                case 'reply':
                    $need(['new']);
                    $d['status'] = 'qualified';
                    break;
                case 'propose':
                    $need(['new', 'qualified']);
                    self::setValue($d, $in);
                    $d['status'] = 'proposal';
                    break;
                case 'win':
                    $need(self::OPEN);
                    self::setValue($d, $in);
                    $d['status'] = 'won';
                    $d['wonAt'] = $now;
                    unset($d['followUpAt']);
                    break;
                case 'lose':
                    $need(self::OPEN);
                    $d['status'] = 'lost';
                    $d['lostReason'] = $note;
                    unset($d['followUpAt']);
                    break;
                case 'reopen':
                    $need(['won', 'lost']);
                    $d['status'] = 'qualified';
                    unset($d['wonAt'], $d['lostReason']);
                    break;
                case 'update':
                    self::update($d, $in);
                    break;
                default:
                    Http::fail(400, 'bad_action', 'إجراء غير معروف.');
            }
            if (in_array($action, ['reply', 'propose', 'win'], true)) {
                $d['respondedAt'] ??= $now;
            }
            $d['history'][] = array_filter(['action' => $action, 'at' => $now, 'by' => self::who($user), 'note' => $note], static fn ($v): bool => $v !== '');
            $d['history'] = array_slice($d['history'], -200);
            Db::run('UPDATE documents SET status = ?, data = ?, title = ?, updated_at = ? WHERE id = ?',
                [$d['status'], cc_json($d), Store::titleOf(Store::collection('leads'), $d, $id), cc_now(), $id]);
            Audit::log((int) $user['id'], 'lead-' . $action, 'leads', $id);
            $pdo->exec('COMMIT');
        } catch (Throwable $e) {
            $pdo->exec('ROLLBACK');
            throw $e;
        }
        return self::present(Store::get('leads', $id));
    }

    /** @param array<string,mixed> $d @param array<string,mixed> $in */
    private static function setValue(array &$d, array $in): void
    {
        $v = $in['value'] ?? null;
        if ($v === null || $v === '') {
            return;
        }
        if (!is_numeric($v) || $v < 0 || $v > 100000000) {
            Http::fail(422, 'validation', 'اكتب القيمة كرقم صحيح.');
        }
        $d['value'] = round((float) $v, 2);
    }

    /** The few fields that can be edited after a lead arrives. @param array<string,mixed> $d @param array<string,mixed> $in */
    private static function update(array &$d, array $in): void
    {
        $editable = ['name', 'organization', 'phone', 'email', 'service', 'value', 'followUpAt', 'internalNote'];
        $fields = array_values(array_filter(Store::collection('leads')['fields'], static fn (array $f): bool => in_array($f['name'], $editable, true)));
        $errors = [];
        $clean = Validator::run($fields, array_intersect_key($in, array_flip($editable)), $d, '', $errors, false);
        if ($errors !== []) {
            Http::fail(422, 'validation', (string) reset($errors), ['errors' => $errors]);
        }
        foreach ($editable as $key) {
            unset($d[$key]);
        }
        $d = $clean + $d;
    }

    /** One step from a won lead: the client (reused when the e-mail or phone matches) and a project linked to it. @param array<string,mixed> $user @return array<string,mixed> */
    public static function makeProject(int $id, array $user): array
    {
        $d = Store::get('leads', $id)['data'];
        if (($d['status'] ?? '') !== 'won') {
            Http::fail(409, 'bad_transition', 'سجّل الاتفاق الأول، وبعدها افتح المشروع.');
        }
        if (isset($d['project']) && Store::exists('projects', (int) $d['project'])) {
            return ['projectId' => (int) $d['project']];
        }
        $client = null;
        foreach (['email', 'phone'] as $key) {
            if ($client === null && !empty($d[$key])) {
                $client = Db::value("SELECT id FROM documents WHERE collection = 'clients' AND json_extract(data, '$.{$key}') = ? ORDER BY id LIMIT 1", [$d[$key]]);
            }
        }
        $name = (string) ($d['organization'] ?? $d['name'] ?? '');
        if ($client === null) {
            $client = Store::save('clients', null, array_filter(['name' => $name, 'contactName' => $d['name'] ?? '', 'phone' => $d['phone'] ?? '', 'email' => $d['email'] ?? '', 'status' => 'active']), $user)['id'];
        }
        $service = isset($d['service']) ? Store::row('services', (int) $d['service']) : null;
        $serviceName = $service !== null ? (string) (json_decode((string) $service['data'], true)['titleArabic'] ?? '') : '';
        $project = Store::save('projects', null, array_filter([
            'title' => mb_substr($serviceName !== '' ? "{$serviceName} · {$name}" : $name, 0, 200), 'client' => (int) $client,
            'service' => $service !== null ? (int) $service['id'] : null, 'brief' => $d['message'] ?? '', 'value' => $d['value'] ?? null,
            'status' => 'planning', 'startDate' => gmdate('Y-m-d'),
        ], static fn ($v): bool => $v !== null && $v !== ''), $user);
        $d['project'] = (int) $project['id'];
        $d['history'][] = ['action' => 'project', 'at' => gmdate('Y-m-d\TH:i:s\Z'), 'by' => self::who($user)];
        Db::run('UPDATE documents SET data = ?, updated_at = ? WHERE id = ?', [cc_json($d), cc_now(), $id]);
        return ['projectId' => (int) $project['id']];
    }

    /** @param array<string,mixed> $user */
    private static function who(array $user): string
    {
        return (string) (($user['name'] ?? '') !== '' ? $user['name'] : ($user['email'] ?? ''));
    }

    /** Adds the service name the screens show. @param array<string,mixed> $doc @return array<string,mixed> */
    public static function present(array $doc): array
    {
        return self::presentAll([$doc])[0];
    }

    /** @param list<array<string,mixed>> $docs @return list<array<string,mixed>> */
    public static function presentAll(array $docs): array
    {
        $ids = array_values(array_unique(array_filter(array_map(static fn (array $x): int => (int) ($x['data']['service'] ?? 0), $docs))));
        $names = [];
        if ($ids !== []) {
            $marks = implode(',', array_fill(0, count($ids), '?'));
            foreach (Db::all("SELECT id, data FROM documents WHERE collection = 'services' AND id IN ($marks)", $ids) as $row) {
                $s = json_decode((string) $row['data'], true) ?: [];
                $names[(int) $row['id']] = ['id' => (int) $row['id'], 'code' => $s['code'] ?? '', 'name' => $s['titleArabic'] ?? '', 'price' => $s['priceText'] ?? ''];
            }
        }
        foreach ($docs as &$doc) {
            $doc['service'] = $names[(int) ($doc['data']['service'] ?? 0)] ?? null;
        }
        return $docs;
    }

    public static function csv(): string
    {
        cc_schema(); // defines the CC_LEAD_* labels used below
        $cols = ['code' => 'الكود', 'createdAt' => 'التاريخ', 'status' => 'المرحلة', 'source' => 'المصدر', 'name' => 'الاسم', 'organization' => 'الجهة', 'phone' => 'الموبايل',
            'email' => 'البريد', 'serviceName' => 'الخدمة', 'value' => 'القيمة', 'followUpAt' => 'المتابعة', 'lostReason' => 'سبب عدم الاكتمال', 'message' => 'الرسالة', 'internalNote' => 'ملاحظة داخلية'];
        $cell = static function (mixed $value): string {
            $s = is_scalar($value) ? (string) $value : '';
            if ($s !== '' && preg_match('/^\s*[=+\-@\t\r]/', $s)) {
                $s = "'" . $s; // stop spreadsheet formula injection from visitor-typed text
            }
            return '"' . str_replace('"', '""', $s) . '"';
        };
        $out = "\xEF\xBB\xBF" . implode(',', array_map($cell, array_values($cols))) . "\r\n";
        $rows = Db::all("SELECT * FROM documents WHERE collection = 'leads' ORDER BY created_at DESC, id DESC LIMIT 5000");
        foreach (self::presentAll(array_map([Store::class, 'shape'], $rows)) as $doc) {
            $d = $doc['data'];
            $d['createdAt'] = $doc['createdAt'];
            $d['status'] = CC_LEAD_STATUS[$doc['status'] ?? ''] ?? '';
            $d['source'] = CC_LEAD_SOURCE[$d['source'] ?? ''] ?? '';
            $d['serviceName'] = $doc['service']['name'] ?? ($d['inquiry'] ?? '');
            $out .= implode(',', array_map(static fn (string $k): string => $cell($d[$k] ?? ''), array_keys($cols))) . "\r\n";
        }
        return $out;
    }
}
