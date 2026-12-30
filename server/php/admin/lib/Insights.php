<?php
declare(strict_types=1);

/**
 * Read-only aggregates behind the dashboard. Nothing here writes: every number comes from rows the team already keeps
 * (leads, projects, services, posts, audit log). "Today" and the daily buckets follow Africa/Cairo.
 *
 * Each section is computed on its own and guarded, so a problem in one leaves that tile empty instead of taking the
 * whole dashboard down.
 */
final class Insights
{
    private const TZ = 'Africa/Cairo';
    private const DUE_SOON_DAYS = 3;
    private const DUE_NEAR_DAYS = 14;

    /** @param array<string,mixed> $user @return array<string,mixed> */
    public static function build(array $user): array
    {
        $now = new DateTimeImmutable('now', new DateTimeZone(self::TZ));
        $out = [
            'generatedAt' => gmdate('Y-m-d\TH:i:s\Z'),
            'timezone' => self::TZ,
            'content' => self::safe(static fn () => self::content($now), ['ready' => 0, 'late' => 0, 'next' => []]),
        ];
        if (($user['role'] ?? '') !== 'admin') {
            return $out;
        }
        $settings = Store::getGlobal('studio-settings')['data'];
        $settings = is_array($settings) ? $settings : [];
        $target = (int) ($settings['replyTargetHours'] ?? 4);
        $out['inbox'] = self::safe(static fn () => self::inbox(), ['unread' => 0, 'latest' => []]);
        $out['deadlines'] = self::safe(static fn () => self::deadlines($now), ['critical' => [], 'low' => [], 'ok' => 0, 'total' => 0]);
        $out['registry'] = self::safe(static fn () => self::registry($now), ['total' => 0, 'active' => 0, 'late' => 0, 'weeks' => [], 'latest' => []]);
        $out += self::safe(static fn () => self::leads($now, $target), []);
        $out['goal'] = isset($settings['monthlyGoal']) ? (float) $settings['monthlyGoal'] : null;
        $out['activity'] = self::safe(static fn () => self::activity(), []);
        $out += self::safe(static fn () => self::health($out, $user, $settings, $now), ['health' => null, 'checklist' => []]);
        return $out;
    }

    /** @template T @param callable():T $fn @param T $fallback @return T */
    private static function safe(callable $fn, mixed $fallback): mixed
    {
        try {
            return $fn();
        } catch (Throwable $e) {
            error_log('CC insights failed: ' . $e->getMessage());
            return $fallback;
        }
    }

    /** @param array<string,mixed> $row @return array<string,mixed> */
    private static function data(array $row): array
    {
        $d = json_decode((string) $row['data'], true);
        return is_array($d) ? $d : [];
    }

    /** Whole calendar days from today to a Y-m-d date (negative = already past). */
    private static function daysTo(string $ymd, DateTimeImmutable $now): ?int
    {
        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $ymd, new DateTimeZone('UTC'));
        return $day === false ? null : (int) round(($day->getTimestamp() - strtotime($now->format('Y-m-d') . ' UTC')) / 86400);
    }

    /* ───────────── content plan ───────────── */

    /** @return array<string,mixed> what is ready, what missed its date and what comes next */
    private static function content(DateTimeImmutable $now): array
    {
        $ready = 0;
        $late = 0;
        $next = [];
        foreach (Db::all("SELECT id, title, status, data FROM documents WHERE collection = 'posts' AND status IN ('idea', 'draft', 'ready') ORDER BY json_extract(data, '$.publishAt') IS NULL, json_extract(data, '$.publishAt'), id LIMIT 500") as $row) {
            $ready += $row['status'] === 'ready' ? 1 : 0;
            $at = (string) (self::data($row)['publishAt'] ?? '');
            $left = $at !== '' ? self::daysTo($at, $now) : null;
            $late += $left !== null && $left < 0 ? 1 : 0;
            if ($left !== null && $left >= 0 && count($next) < 3) {
                $next[] = ['id' => (int) $row['id'], 'title' => (string) $row['title'], 'status' => (string) $row['status'], 'date' => $at];
            }
        }
        return ['ready' => $ready, 'late' => $late, 'next' => $next];
    }

    /* ───────────── inbox and projects ───────────── */

    /** @return array<string,mixed> */
    private static function inbox(): array
    {
        $latest = [];
        foreach (Db::all("SELECT * FROM documents WHERE collection = 'leads' ORDER BY created_at DESC, id DESC LIMIT 3") as $row) {
            $latest[] = Store::shape($row);
        }
        $latest = array_map(static fn (array $x): array => [
            'id' => $x['id'], 'name' => (string) ($x['data']['name'] ?? ''),
            'subject' => (string) ($x['service']['name'] ?? '') !== '' ? $x['service']['name'] : mb_substr((string) ($x['data']['message'] ?? $x['data']['inquiry'] ?? ''), 0, 90),
            'unread' => $x['status'] === 'new', 'createdAt' => $x['createdAt'],
        ], Leads::presentAll($latest));
        return ['unread' => (int) Db::value("SELECT COUNT(*) FROM documents WHERE collection = 'leads' AND status = 'new'"), 'latest' => $latest];
    }

    /** Running projects by how close their delivery date is. @return array<string,mixed> */
    private static function deadlines(DateTimeImmutable $now): array
    {
        $critical = [];
        $low = [];
        $ok = 0;
        foreach (Db::all("SELECT id, title, data FROM documents WHERE collection = 'projects' AND status IN ('planning', 'in_progress', 'review') ORDER BY id LIMIT 1000") as $row) {
            $d = self::data($row);
            $left = isset($d['dueDate']) ? self::daysTo((string) $d['dueDate'], $now) : null;
            if ($left === null) {
                continue; // no delivery date written yet
            }
            $window = isset($d['startDate']) ? max(1, $left - (int) self::daysTo((string) $d['startDate'], $now)) : 30;
            $item = ['id' => (int) $row['id'], 'title' => (string) $row['title'], 'left' => $left, 'window' => $window, 'date' => $d['dueDate']];
            if ($left <= self::DUE_SOON_DAYS) {
                $critical[] = $item;
            } elseif ($left <= self::DUE_NEAR_DAYS) {
                $low[] = $item;
            } else {
                $ok++;
                $later = !isset($later) || $left < $later['left'] ? $item : $later;
            }
        }
        $byDate = static fn (array $a, array $b): int => $a['left'] <=> $b['left'];
        usort($critical, $byDate);
        usort($low, $byDate);
        return ['critical' => $critical, 'low' => $low, 'ok' => $ok, 'total' => count($critical) + count($low) + $ok,
            'nearest' => $critical[0] ?? $low[0] ?? $later ?? null];
    }

    /** Every project by status plus how many were opened per week over the last 12 weeks. @return array<string,mixed> */
    private static function registry(DateTimeImmutable $now): array
    {
        $by = [];
        foreach (Db::all("SELECT status, COUNT(*) AS c FROM documents WHERE collection = 'projects' GROUP BY status") as $row) {
            $by[(string) $row['status']] = (int) $row['c'];
        }
        $utc = new DateTimeZone('UTC');
        $today = $now->setTime(0, 0);
        $weeks = array_fill(0, 12, ['count' => 0]);
        $since = $today->modify('-83 days')->setTimezone($utc)->format('Y-m-d H:i:s');
        foreach (Db::all("SELECT created_at FROM documents WHERE collection = 'projects' AND created_at >= ?", [$since]) as $row) {
            $created = (new DateTimeImmutable((string) $row['created_at'], $utc))->setTimezone($now->getTimezone());
            $i = 11 - intdiv(max(0, -(int) self::daysTo($created->format('Y-m-d'), $now)), 7);
            if ($i >= 0) {
                $weeks[$i]['count']++;
            }
        }
        $latest = [];
        foreach (Db::all("SELECT id, title, status FROM documents WHERE collection = 'projects' ORDER BY updated_at DESC, id DESC LIMIT 3") as $row) {
            $latest[] = ['id' => (int) $row['id'], 'title' => (string) $row['title'], 'status' => (string) $row['status']];
        }
        return [
            'total' => array_sum($by), 'active' => ($by['planning'] ?? 0) + ($by['in_progress'] ?? 0) + ($by['review'] ?? 0),
            'paused' => $by['paused'] ?? 0, 'delivered' => $by['delivered'] ?? 0, 'weeks' => $weeks, 'latest' => $latest,
        ];
    }

    /** @return list<array<string,mixed>> the latest staff actions (admins only) */
    private static function activity(): array
    {
        $rows = Db::all(
            'SELECT a.id, a.action, a.collection, a.doc_id, a.created_at, u.name AS user_name, u.email AS user_email
             FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 30'
        );
        $out = [];
        foreach ($rows as $row) {
            $out[] = [
                'id' => (int) $row['id'],
                'action' => (string) $row['action'],
                'collection' => $row['collection'] !== null ? (string) $row['collection'] : null,
                'docId' => $row['doc_id'] !== null ? (int) $row['doc_id'] : null,
                'user' => (string) (($row['user_name'] ?? '') !== '' ? $row['user_name'] : ($row['user_email'] ?? '')),
                'at' => cc_iso((string) $row['created_at']),
            ];
        }
        return $out;
    }

    /* ───────────── leads ───────────── */

    /** @return array<string,mixed> */
    private static function leads(DateTimeImmutable $now, int $target): array
    {
        $tz = $now->getTimezone();
        $today = $now->setTime(0, 0);
        $todayKey = $today->format('Y-m-d');
        $key = static fn (int $ago): string => $today->modify("-$ago days")->format('Y-m-d');

        // Leads that arrived in the last 60 days, plus older ones whose deal closed inside that window.
        $since = $today->modify('-59 days')->setTimezone(new DateTimeZone('UTC'));
        $leads = [];
        foreach (Db::all(
            "SELECT id, status, data, created_at FROM documents WHERE collection = 'leads' AND created_at >= ?
             UNION SELECT id, status, data, created_at FROM documents WHERE collection = 'leads' AND status = 'won' AND json_extract(data, '$.wonAt') >= ?
             ORDER BY created_at DESC, id DESC LIMIT 5000",
            [$since->format('Y-m-d H:i:s'), $since->format('Y-m-d\TH:i:s\Z')]
        ) as $row) {
            $created = self::parse((string) $row['created_at'], $tz);
            if ($created !== null) {
                $leads[] = ['id' => (int) $row['id'], 'status' => (string) $row['status'], 'd' => self::data($row), 'created' => $created, 'day' => $created->format('Y-m-d')];
            }
        }

        $arrived = [];  // day => status => count
        $won = [];      // day => [value, count]
        $sources = [];
        $wanted = [];
        $month = $key(27);
        foreach ($leads as $l) {
            $arrived[$l['day']][$l['status']] = ($arrived[$l['day']][$l['status']] ?? 0) + 1;
            if ($l['status'] === 'won' && ($at = self::parse((string) ($l['d']['wonAt'] ?? ''), $tz)) !== null) {
                $day = $at->format('Y-m-d');
                $won[$day][0] = ($won[$day][0] ?? 0.0) + (float) ($l['d']['value'] ?? 0);
                $won[$day][1] = ($won[$day][1] ?? 0) + 1;
            }
            if ($l['day'] >= $month) {
                $s = (string) ($l['d']['source'] ?? 'site');
                $sources[$s] = ($sources[$s] ?? 0) + 1;
                if (isset($l['d']['service'])) {
                    $wanted[(int) $l['d']['service']] = ($wanted[(int) $l['d']['service']] ?? 0) + 1;
                }
            }
        }
        $span = static function (int $from, int $to) use ($won, $arrived, $key): array { // days ago, older edge first → [won value, deals, leads]
            $value = 0.0;
            $deals = 0;
            $count = 0;
            for ($a = $from; $a >= $to; $a--) {
                $value += $won[$key($a)][0] ?? 0;
                $deals += $won[$key($a)][1] ?? 0;
                $count += array_sum($arrived[$key($a)] ?? []);
            }
            return [round($value, 2), $deals, $count];
        };
        $period = static function (array $edges, int $days, array $dates) use ($span): array { // $edges: [from, to] per bar
            $r = ['dates' => $dates, 'current' => [], 'previous' => []];
            foreach ($edges as [$from, $to]) {
                $r['current'][] = $span($from, $to)[0];
                $r['previous'][] = $span($from + $days, $to + $days)[0];
            }
            [$r['total'], $r['deals'], $r['leads']] = $span($days - 1, 0);
            [$r['prevTotal'], $r['prevDeals'], $r['prevLeads']] = $span(2 * $days - 1, $days);
            return $r;
        };
        $daily = array_map(static fn (int $i): array => [$i, $i], range(6, 0));
        $weekly = array_map(static fn (int $w): array => [$w * 7 + 6, $w * 7], range(3, 0));

        $days = [];
        for ($i = 29; $i >= 0; $i--) {
            $all = $arrived[$key($i)] ?? [];
            $days[] = ['date' => $key($i), 'count' => array_sum($all), 'status' => $all];
        }
        $cur = $span(14, 0)[2];
        $prev = $span(29, 15)[2];
        arsort($sources);
        arsort($wanted);

        $status = [];
        foreach (Db::all("SELECT status, COUNT(*) AS c FROM documents WHERE collection = 'leads' GROUP BY status") as $row) {
            $status[(string) $row['status']] = (int) $row['c'];
        }
        return [
            'today' => ['leads' => array_sum($arrived[$todayKey] ?? []), 'won' => round((float) ($won[$todayKey][0] ?? 0), 2), 'deals' => $won[$todayKey][1] ?? 0],
            'lastLead' => $leads === [] ? null : ['id' => $leads[0]['id'], 'at' => $leads[0]['created']->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'), 'source' => (string) ($leads[0]['d']['source'] ?? 'site')],
            'pipeline' => [
                'new' => $status['new'] ?? 0, 'qualified' => $status['qualified'] ?? 0, 'proposal' => $status['proposal'] ?? 0,
                'won' => $status['won'] ?? 0, 'lost' => $status['lost'] ?? 0, 'won30' => $span(29, 0)[1], 'total' => array_sum($status),
                'newToday' => (int) ($arrived[$todayKey]['new'] ?? 0),
                'openValue' => round((float) Db::value("SELECT COALESCE(SUM(json_extract(data, '$.value')), 0) FROM documents WHERE collection = 'leads' AND status IN ('new', 'qualified', 'proposal')"), 2),
            ],
            'revenue' => ['week' => $period($daily, 7, array_map($key, range(6, 0))), 'month' => $period($weekly, 28, array_map(static fn (int $w): string => $key($w * 7 + 6), range(3, 0)))],
            'days' => $days,
            'trend' => ['current' => $cur, 'previous' => $prev, 'pct' => $prev > 0 ? (int) round(($cur - $prev) / $prev * 100) : null],
            'sources' => array_map(static fn (string $s, int $n): array => ['source' => $s, 'count' => $n], array_keys($sources), $sources),
            'reply' => self::replyTimes($leads, $today, $tz, $target),
            'needsAction' => self::needsAction($now),
            'topServices' => self::topServices(array_slice($wanted, 0, 3, true)),
        ];
    }

    /** Average hours between a lead arriving and the first reply (30 days) + the last 14 days as a series. @param list<array<string,mixed>> $leads @return array<string,mixed> */
    private static function replyTimes(array $leads, DateTimeImmutable $today, DateTimeZone $tz, int $target): array
    {
        $perDay = [];
        $hours = [];
        foreach ($leads as $l) {
            $at = self::parse((string) ($l['d']['respondedAt'] ?? ''), $tz);
            if ($at === null || $at < $today->modify('-29 days')) {
                continue;
            }
            $h = max(0.0, ($at->getTimestamp() - $l['created']->getTimestamp()) / 3600);
            $hours[] = $h;
            $perDay[$at->format('Y-m-d')][] = $h;
        }
        $series = [];
        for ($i = 13; $i >= 0; $i--) {
            $vals = $perDay[$today->modify("-$i days")->format('Y-m-d')] ?? [];
            $series[] = $vals === [] ? null : round(array_sum($vals) / count($vals), 1);
        }
        return ['avgHours' => $hours === [] ? null : round(array_sum($hours) / count($hours), 2), 'sample' => count($hours), 'series' => $series, 'targetHours' => $target];
    }

    /** Leads waiting for us: no reply yet, then a follow-up that is due, then open ones with no follow-up date. @return array<string,mixed> */
    private static function needsAction(DateTimeImmutable $now): array
    {
        $rows = Db::all("SELECT * FROM documents WHERE collection = 'leads' AND status IN ('new', 'qualified', 'proposal') ORDER BY created_at DESC, id DESC LIMIT 400");
        $items = [];
        $due = 0;
        foreach (Leads::presentAll(array_map([Store::class, 'shape'], $rows)) as $doc) {
            $d = $doc['data'];
            $left = isset($d['followUpAt']) ? self::daysTo((string) $d['followUpAt'], $now) : null;
            if ($doc['status'] === 'new') {
                $next = 'reply';
            } elseif ($left !== null && $left <= 0) {
                $next = 'follow';
                $due++;
            } elseif ($left === null) {
                $next = 'schedule';
            } else {
                continue; // a follow-up is already planned for a later day
            }
            $items[] = [
                'id' => $doc['id'], 'code' => (string) ($d['code'] ?? ''), 'status' => $doc['status'], 'next' => $next, 'name' => (string) ($d['name'] ?? ''),
                'organization' => (string) ($d['organization'] ?? ''), 'phone' => (string) ($d['phone'] ?? ''), 'email' => (string) ($d['email'] ?? ''),
                'service' => (string) ($doc['service']['name'] ?? ''), 'value' => $d['value'] ?? null, 'source' => (string) ($d['source'] ?? 'site'), 'createdAt' => $doc['createdAt'],
            ];
        }
        $rank = ['reply' => 0, 'follow' => 1, 'schedule' => 2];
        usort($items, static fn (array $a, array $b): int => [$rank[$a['next']], $b['createdAt']] <=> [$rank[$b['next']], $a['createdAt']]);
        return ['total' => count($items), 'due' => $due, 'items' => array_slice($items, 0, 8)];
    }

    /** @param array<int,int> $wanted service id => leads @return list<array<string,mixed>> */
    private static function topServices(array $wanted): array
    {
        if ($wanted === []) {
            return [];
        }
        $marks = implode(',', array_fill(0, count($wanted), '?'));
        $found = [];
        foreach (Db::all("SELECT id, data FROM documents WHERE collection = 'services' AND id IN ($marks)", array_keys($wanted)) as $row) {
            $found[(int) $row['id']] = self::data($row);
        }
        $out = [];
        foreach ($wanted as $id => $count) {
            $s = $found[$id] ?? null;
            if ($s === null) {
                continue;
            }
            $path = isset($s['image']) ? Db::value("SELECT json_extract(data, '$.path') FROM documents WHERE collection = 'media' AND id = ?", [(int) $s['image']]) : null;
            $out[] = ['id' => $id, 'code' => $s['code'] ?? '', 'name' => $s['titleArabic'] ?? '', 'nameEn' => $s['titleEnglish'] ?? '', 'price' => $s['priceText'] ?? '', 'count' => $count, 'image' => $path];
        }
        return $out;
    }

    /* ───────────── health + setup checklist ───────────── */

    /** @param array<string,mixed> $data the sections computed so far @param array<string,mixed> $user @param array<string,mixed> $settings @return array<string,mixed> */
    private static function health(array $data, array $user, array $settings, DateTimeImmutable $now): array
    {
        $new = (int) ($data['pipeline']['new'] ?? 0);
        $reply = $data['reply'] ?? ['avgHours' => null, 'targetHours' => 4];
        $limit = gmdate('Y-m-d H:i:s', $now->getTimestamp() - 3600 * (int) $reply['targetHours']);
        $waiting = (int) Db::value("SELECT COUNT(*) FROM documents WHERE collection = 'leads' AND status = 'new' AND created_at < ?", [$limit]);
        $replyTone = $waiting > 0 ? ['bad', "{$waiting} طلب عدّى هدف الرد"] : ($new > 0 ? ['warn', "{$new} طلب مستني رد"] : ['ok', 'مفيش طلب مستني رد']);

        $due = (int) ($data['needsAction']['due'] ?? 0);
        $followTone = $due > 0 ? ['warn', "{$due} متابعة وصل ميعادها"] : ['ok', 'مفيش متابعات متأخرة'];

        $late = count(array_filter($data['deadlines']['critical'] ?? [], static fn (array $p): bool => $p['left'] < 0));
        $soon = count($data['deadlines']['critical'] ?? []) - $late;
        $projectTone = $late > 0 ? ['bad', "{$late} مشروع متأخر عن موعده"] : ($soon > 0 ? ['warn', "{$soon} مشروع تسليمه خلال 3 أيام"] : ['ok', 'كل المشاريع في ميعادها']);

        $twofa = TwoFactor::isEnabled((int) $user['id']);
        $checks = [
            ['key' => 'reply', 'label' => 'الرد على الطلبات', 'tone' => $replyTone[0], 'detail' => $replyTone[1], 'href' => '#/c/leads?status=new'],
            ['key' => 'follow', 'label' => 'المتابعات', 'tone' => $followTone[0], 'detail' => $followTone[1], 'href' => '#/c/leads'],
            ['key' => 'projects', 'label' => 'المشاريع', 'tone' => $projectTone[0], 'detail' => $projectTone[1], 'href' => '#/c/projects'],
            ['key' => 'security', 'label' => 'حماية الحساب', 'tone' => $twofa ? 'ok' : 'warn', 'detail' => $twofa ? 'التحقق بخطوتين مفعّل' : 'فعّل التحقق بخطوتين من قائمة حسابك', 'href' => '#/users'],
        ];
        $points = ['ok' => 25, 'warn' => 15, 'bad' => 0];

        $has = static fn (string $slug): bool => Db::value('SELECT 1 FROM documents WHERE collection = ? LIMIT 1', [$slug]) !== null;
        $checklist = [
            ['key' => 'account', 'label' => 'إنشاء حساب المدير', 'done' => true, 'href' => null],
            ['key' => 'twofa', 'label' => 'تفعيل التحقق بخطوتين', 'done' => $twofa, 'href' => '#/users'],
            ['key' => 'goal', 'label' => 'تحديد هدف الشهر', 'done' => !empty($settings['monthlyGoal']), 'href' => '#/g/studio-settings'],
            ['key' => 'client', 'label' => 'إضافة أول عميل', 'done' => $has('clients'), 'href' => '#/c/clients/new'],
            ['key' => 'project', 'label' => 'إضافة أول مشروع', 'done' => $has('projects'), 'href' => '#/c/projects/new'],
            ['key' => 'google', 'label' => 'ربط جوجل', 'done' => (bool) (Google::flags()['connected'] ?? false), 'href' => '#/google'],
        ];
        return ['health' => ['score' => array_sum(array_map(static fn (array $c): int => $points[$c['tone']], $checks)), 'checks' => $checks], 'checklist' => $checklist];
    }

    /** Parses an ISO timestamp (or a UTC "Y-m-d H:i:s" column) into the given zone; null when it is empty or malformed. */
    private static function parse(string $value, DateTimeZone $tz): ?DateTimeImmutable
    {
        if ($value === '') {
            return null;
        }
        try {
            return (new DateTimeImmutable($value, new DateTimeZone('UTC')))->setTimezone($tz);
        } catch (Throwable) {
            return null;
        }
    }
}
