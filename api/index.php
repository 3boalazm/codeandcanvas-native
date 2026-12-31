<?php
/* ==========================================================================
   Lead endpoint for the static Hostinger site (build.sh copies it to /api/).

   POST /api/contact · /api/newsletter · /api/career   GET /api/health
   Same request/response contract as server/api.mjs for these forms. Booking is
   not handled here: /book/ keeps its manual request until it has a calendar.

   A lead is "accepted" only after it is stored AND handed to the mail server;
   otherwise the page keeps the visitor's text and offers WhatsApp/email.

   Records live OUTSIDE the public folder (../cc-data, or CC_DATA_DIR), one file
   per month, deleted after the 24 months promised in the privacy policy.
   ========================================================================== */
declare(strict_types=1);
ini_set('display_errors', '0');

const INBOX = 'info@codeandcanvas.net';
const SENDER = 'website@codeandcanvas.net';
const KINDS = ['contact' => 'New inquiry', 'newsletter' => 'Newsletter subscription', 'career' => 'Freelancer application'];

function reply(int $status, array $body): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function field(array $in, string $key, int $max): string {
    $v = is_string($in[$key] ?? null) ? trim($in[$key]) : '';
    $v = preg_replace('/[^\P{C}\n\t]/u', '', str_replace(["\r\n", "\r"], "\n", $v)) ?? '';
    return mb_substr($v, 0, $max);
}
/** One line only: used in mail subjects. */
function line(string $v): string { return trim(preg_replace('/\s+/u', ' ', $v) ?? ''); }

function data_dir(): string {
    $dir = getenv('CC_DATA_DIR') ?: dirname((string) realpath($_SERVER['DOCUMENT_ROOT'])) . '/cc-data';
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) reply(503, ['accepted' => false, 'error' => 'storage unavailable']);
    return $dir;
}

/** Counts this request against its visitor and the whole site, and drops repeats. */
function guard(string $dir, string $ip, string $fingerprint): ?string {
    $fh = @fopen("$dir/recent.json", 'c+');
    if (!$fh || !flock($fh, LOCK_EX)) reply(503, ['accepted' => false, 'error' => 'storage unavailable']);
    $now = time();
    $state = json_decode((string) stream_get_contents($fh), true) ?: [];
    $rows = array_values(array_filter($state, fn($r) => $now - $r['t'] < 86400));
    $mine = count(array_filter($rows, fn($r) => $r['ip'] === $ip && $now - $r['t'] < 600));
    $duplicate = null;
    foreach ($rows as $r) if ($r['fp'] === $fingerprint && ($r['id'] ?? '') !== '' && $now - $r['t'] < 600) $duplicate = $r['id'];
    $limited = $mine >= 10 || count($rows) >= 300;
    if (!$limited && $duplicate === null) {
        $rows[] = ['t' => $now, 'ip' => $ip, 'fp' => $fingerprint, 'id' => ''];
        ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($rows)); fflush($fh);
    }
    flock($fh, LOCK_UN); fclose($fh);
    if ($duplicate === null && $limited) reply(429, ['accepted' => false, 'error' => 'too many requests']);
    return $duplicate;
}
/** Marks the request as delivered, so a repeat within ten minutes is not sent twice. */
function delivered(string $dir, string $fingerprint, string $id): void {
    $fh = @fopen("$dir/recent.json", 'c+');
    if (!$fh || !flock($fh, LOCK_EX)) return;
    $rows = json_decode((string) stream_get_contents($fh), true) ?: [];
    foreach ($rows as &$r) if ($r['fp'] === $fingerprint) $r['id'] = $id;
    unset($r);
    ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($rows)); fflush($fh);
    flock($fh, LOCK_UN); fclose($fh);
}

$path = trim((string) parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH), '/');
$kind = preg_replace('~^api/~', '', $path);
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($kind === 'health' && $method === 'GET') reply(200, ['ok' => true, 'service' => 'cc-lead-mail', 'booking' => false]);
if (!isset(KINDS[$kind])) reply(404, ['accepted' => false, 'error' => 'unknown endpoint']);
if ($method !== 'POST') reply(405, ['accepted' => false, 'error' => 'method not allowed']);

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$originHost = parse_url($origin, PHP_URL_HOST) . (($port = parse_url($origin, PHP_URL_PORT)) ? ":$port" : '');
if ($origin !== '' && $originHost !== ($_SERVER['HTTP_HOST'] ?? '')) reply(403, ['accepted' => false, 'error' => 'cross-origin request refused']);
if (!str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) reply(415, ['accepted' => false, 'error' => 'JSON required']);
$raw = (string) file_get_contents('php://input', false, null, 0, 65537);
if (strlen($raw) > 65536) reply(413, ['accepted' => false, 'error' => 'payload too large']);
$in = json_decode($raw, true);
if (!is_array($in)) reply(400, ['accepted' => false, 'error' => 'invalid JSON']);
if (!empty($in['_hp'])) reply(400, ['accepted' => false, 'error' => 'rejected']);

$email = strtolower(field($in, 'email', 200));
$name = line(field($in, 'first_name', 120) . ' ' . field($in, 'last_name', 120)) ?: line(field($in, 'name', 160));
$message = field($in, 'message', 4000);
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) reply(422, ['accepted' => false, 'error' => 'valid email required']);
if (!in_array($in['consent'] ?? null, [true, 'on', 'yes'], true)) reply(422, ['accepted' => false, 'error' => 'consent required']);
if ($kind !== 'newsletter' && $name === '') reply(422, ['accepted' => false, 'error' => 'name required']);
if ($kind === 'contact' && mb_strlen($message) < 5) reply(422, ['accepted' => false, 'error' => 'message too short']);
if (preg_match_all('~https?://~i', $message) > 3) reply(422, ['accepted' => false, 'error' => 'too many links']);

$dir = data_dir();
$fingerprint = hash('sha256', "$kind|$email|$message");
$duplicate = guard($dir, substr(hash('sha256', $_SERVER['REMOTE_ADDR'] ?? ''), 0, 16), $fingerprint);
if ($duplicate !== null) reply(200, ['accepted' => true, 'id' => $duplicate, 'duplicate' => true]);

$lead = [
    'id' => 'lead-' . base_convert((string) time(), 10, 36) . '-' . bin2hex(random_bytes(4)),
    'createdAt' => gmdate('Y-m-d\TH:i:s\Z'), 'kind' => $kind, 'name' => $name, 'email' => $email,
    'phone' => line(field($in, 'phone', 60)), 'organization' => line(field($in, 'organization', 200)),
    'inquiry' => line(field($in, 'inquiry', 200)), 'message' => $message,
    'page' => line(field($in, 'page', 80)), 'lang' => ($in['lang'] ?? '') === 'ar' ? 'ar' : 'en', 'consent' => true,
];
/* Freelancer applications carry extra fields; keep them without trusting their names. */
$extra = [];
foreach ($in as $key => $value) {
    if (isset($lead[$key]) || in_array($key, ['first_name', 'last_name', '_hp'], true) || !is_string($value) || count($extra) >= 12) continue;
    $label = preg_replace('/[^a-z0-9_ -]/i', '', (string) $key);
    if ($label !== '' && ($text = field($in, (string) $key, 1000)) !== '') $extra[$label] = $text;
}
if ($extra) $lead['extra'] = $extra;

$file = "$dir/leads-" . gmdate('Y-m') . '.jsonl';
$stored = @file_put_contents($file, json_encode($lead, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
if ($stored === false) reply(503, ['accepted' => false, 'error' => 'storage unavailable']);
@chmod($file, 0600);
$oldest = 'leads-' . gmdate('Y-m', strtotime('first day of -24 months')) . '.jsonl';
foreach (glob("$dir/leads-*.jsonl") ?: [] as $old) if (basename($old) < $oldest) @unlink($old);

$body = '';
foreach (['name' => 'Name', 'email' => 'Email', 'phone' => 'Phone', 'organization' => 'Company', 'inquiry' => 'Service'] as $key => $label)
    if ($lead[$key] !== '') $body .= "$label: {$lead[$key]}\n";
foreach ($extra as $label => $value) $body .= ucfirst(str_replace('_', ' ', $label)) . ": $value\n";
$body .= ($message !== '' ? "\n$message\n" : '') . "\n--\n{$lead['id']} · {$lead['page']} · {$lead['lang']} · consent given\n";
$subject = KINDS[$kind] . ($name !== '' ? " — $name" : '') . ($lead['inquiry'] !== '' ? " · {$lead['inquiry']}" : '');
$sent = @mail(INBOX, mb_encode_mimeheader(mb_substr($subject, 0, 150), 'UTF-8', 'B', "\r\n"), chunk_split(base64_encode($body)), [
    'From' => 'Code & Canvas website <' . SENDER . '>', 'Reply-To' => $email, 'MIME-Version' => '1.0',
    'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64',
], '-f' . SENDER);
if (!$sent) reply(502, ['accepted' => false, 'error' => 'delivery failed']);
delivered($dir, $fingerprint, $lead['id']);
reply(201, ['accepted' => true, 'id' => $lead['id']]);
