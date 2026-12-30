<?php
declare(strict_types=1);

/**
 * Google, read-only: Search Console, Analytics 4 and PageSpeed Insights inside the dashboard
 * (what Site Kit does in WordPress).
 *
 *  - The owner creates one OAuth client in Google Cloud and puts its id/secret in cc-data/admin/config.php ('google').
 *  - «Connect» is the standard authorization-code flow: `state` bound to the admin's session + PKCE, read-only
 *    scopes only. The refresh token is stored encrypted (AES-256-GCM, key derived from cc-data/admin/config.php secrets) in the
 *    `globals` table under keys that are NOT part of the schema, so no generic endpoint can read them and
 *    «نشر المحتوى» never exports them. No new table, so nothing to import on the host.
 *  - Reports are fetched on demand, cached in the same table, and served stale when Google can't be reached.
 *  - Nothing here ever writes to the owner's Google account.
 *
 * Every route that reaches this class is admin-only (see index.php).
 */
final class Google
{
    private const SCOPE_GSC = 'https://www.googleapis.com/auth/webmasters.readonly';
    private const SCOPE_GA = 'https://www.googleapis.com/auth/analytics.readonly';
    private const KEY_CONN = 'sys_google';
    private const CACHE_PREFIX = 'sys_gc_';
    private const STATE_TTL = 600;
    private const DAY_CHOICES = [7, 28, 90];
    private const ENDPOINTS = [
        'auth' => 'https://accounts.google.com/o/oauth2/v2/auth',
        'token' => 'https://oauth2.googleapis.com/token',
        'revoke' => 'https://oauth2.googleapis.com/revoke',
        'gsc' => 'https://www.googleapis.com/webmasters/v3',
        'gadata' => 'https://analyticsdata.googleapis.com/v1beta',
        'gaadmin' => 'https://analyticsadmin.googleapis.com/v1beta',
        'psi' => 'https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed',
    ];
    private const GOOGLE_HOSTS_FOR_LINKS = ['console.developers.google.com', 'console.cloud.google.com'];

    /* ───────────── configuration ───────────── */

    /** @return array<string,mixed> */
    private static function cfg(): array
    {
        $cfg = cc_cfg('google', []);
        return is_array($cfg) ? $cfg : [];
    }

    private static function clientId(): string
    {
        return trim((string) (self::cfg()['client_id'] ?? ''));
    }

    private static function clientSecret(): string
    {
        return trim((string) (self::cfg()['client_secret'] ?? ''));
    }

    public static function isConfigured(): bool
    {
        return self::clientId() !== '' && self::clientSecret() !== '';
    }

    /** Tests only: lets the suite point every Google endpoint at a local fake and allows plain http. */
    private static function sandbox(): bool
    {
        return (self::cfg()['sandbox'] ?? false) === true;
    }

    private static function endpoint(string $name): string
    {
        $over = self::cfg()['endpoints'] ?? null;
        if (self::sandbox() && is_array($over) && isset($over[$name]) && is_string($over[$name])) {
            return $over[$name];
        }
        return self::ENDPOINTS[$name];
    }

    /** The exact URL to register under «Authorized redirect URIs» in Google Cloud. */
    public static function redirectUri(): string
    {
        $fixed = self::cfg()['redirect_uri'] ?? '';
        if (is_string($fixed) && trim($fixed) !== '') {
            return trim($fixed);
        }
        $origin = rtrim((string) cc_cfg('site_url', ''), '/');
        if ($origin === '') {
            $origin = (cc_is_https() ? 'https' : 'http') . '://' . (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
        }
        $script = (string) ($_SERVER['SCRIPT_NAME'] ?? '/admin-api/index.php');
        return $origin . $script . '?r=google_callback';
    }

    private static function siteHost(): string
    {
        $site = (string) cc_cfg('site_url', '');
        $host = $site !== '' ? (string) parse_url($site, PHP_URL_HOST) : (string) parse_url('//' . (string) ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST);
        return (string) preg_replace('/^www\./i', '', strtolower($host));
    }

    private static function siteOrigin(): string
    {
        $site = rtrim((string) cc_cfg('site_url', ''), '/');
        return $site !== '' ? $site : (cc_is_https() ? 'https' : 'http') . '://' . (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    }

    /* ───────────── storage (connection + cache live in `globals`, outside the schema) ───────────── */

    /** @return array<string,mixed>|null */
    private static function load(): ?array
    {
        $row = Db::one('SELECT data FROM globals WHERE k = ?', [self::KEY_CONN]);
        if ($row === null) {
            return null;
        }
        $data = json_decode((string) $row['data'], true);
        return is_array($data) && isset($data['refresh']) ? $data : null;
    }

    /** @param array<string,mixed> $conn */
    private static function save(array $conn): void
    {
        self::put(self::KEY_CONN, cc_json($conn));
    }

    private static function put(string $key, string $json): void
    {
        $now = cc_now();
        try {
            Db::run('INSERT INTO globals (k, data, updated_at) VALUES (?, ?, ?)', [$key, $json, $now]);
        } catch (PDOException $e) {
            if (!Db::isUniqueViolation($e)) {
                throw $e;
            }
            Db::run('UPDATE globals SET data = ?, updated_at = ? WHERE k = ?', [$json, $now, $key]);
        }
    }

    /** @return array<string,mixed> */
    private static function requireConnection(): array
    {
        if (!self::isConfigured()) {
            throw new ApiError(503, 'google_not_configured', 'ربط Google لسه ما اتجهّزش: ضيف بيانات الـOAuth في cc-data/admin/config.php.');
        }
        $conn = self::load();
        if ($conn === null) {
            throw new ApiError(409, 'google_not_connected', 'حساب Google مش مربوط لسه.');
        }
        if (!empty($conn['needsReconnect'])) {
            throw new ApiError(409, 'google_reconnect', 'انتهت صلاحية ربط حساب Google. اربط الحساب تاني.');
        }
        return $conn;
    }

    /** @return array{at:int,v:array<string,mixed>}|null */
    private static function cacheGet(string $key): ?array
    {
        $row = Db::one('SELECT data FROM globals WHERE k = ?', [self::cacheKey($key)]);
        if ($row === null) {
            return null;
        }
        $d = json_decode((string) $row['data'], true);
        return is_array($d) && isset($d['at'], $d['v']) && is_array($d['v']) ? ['at' => (int) $d['at'], 'v' => $d['v']] : null;
    }

    /** @param array<string,mixed> $value */
    private static function cachePut(string $key, array $value): void
    {
        self::put(self::cacheKey($key), cc_json(['at' => time(), 'v' => $value]));
        if (random_int(1, 40) === 1) {
            Db::run("DELETE FROM globals WHERE k LIKE ? ESCAPE '!' AND updated_at < ?", [Db::likeEscape(self::CACHE_PREFIX) . '%', gmdate('Y-m-d H:i:s', time() - 3 * 86400)]);
        }
    }

    private static function cacheKey(string $key): string
    {
        return self::CACHE_PREFIX . substr(sha1($key), 0, 24);
    }

    /**
     * Serve a fresh-enough cached copy, else fetch. When Google fails and an older copy exists, that copy is
     * returned flagged `stale` so a hiccup never blanks the screen.
     *
     * @param callable():array<string,mixed> $fetch @return array<string,mixed>
     */
    private static function cached(string $key, int $ttl, bool $force, callable $fetch): array
    {
        $hit = self::cacheGet($key);
        if ($hit !== null && !$force && time() - $hit['at'] < $ttl) {
            return $hit['v'] + ['fetchedAt' => gmdate('Y-m-d\TH:i:s\Z', $hit['at']), 'cached' => true];
        }
        try {
            $fresh = $fetch();
        } catch (ApiError $e) {
            if ($hit !== null && in_array($e->errorCode, ['google_unreachable', 'google_quota', 'google_api'], true)) {
                return $hit['v'] + ['fetchedAt' => gmdate('Y-m-d\TH:i:s\Z', $hit['at']), 'cached' => true, 'stale' => true, 'staleReason' => $e->getMessage()];
            }
            throw $e;
        }
        self::cachePut($key, $fresh);
        return $fresh + ['fetchedAt' => gmdate('Y-m-d\TH:i:s\Z'), 'cached' => false];
    }

    /** «تحديث» presses are capped so a stuck button can't burn Google's quota; past the cap the cached copy is served. */
    private static function forceAllowed(): bool
    {
        return RateLimit::hit('google-refresh', 40, 300);
    }

    /* ───────────── token encryption ───────────── */

    private static function key(): string
    {
        return hash_hkdf('sha256', self::clientSecret() . '|' . cc_secret(), 32, 'cc-google-tokens-v1');
    }

    private static function seal(string $plain): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if ($cipher === false) {
            throw new ApiError(500, 'google_crypto', 'تعذّر تشفير بيانات الربط (إضافة OpenSSL).');
        }
        return rtrim(strtr(base64_encode("\x01" . $iv . $tag . $cipher), '+/', '-_'), '=');
    }

    private static function unseal(string $sealed): ?string
    {
        $raw = base64_decode(strtr($sealed, '-_', '+/'), true);
        if ($raw === false || strlen($raw) < 30 || $raw[0] !== "\x01") {
            return null;
        }
        $plain = openssl_decrypt(substr($raw, 29), 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, substr($raw, 1, 12), substr($raw, 13, 16));
        return $plain === false ? null : $plain;
    }

    /* ───────────── HTTP ───────────── */

    /**
     * @param list<string> $headers
     * @return array{status:int,body:string,json:?array<string,mixed>}
     */
    private static function request(string $method, string $url, array $headers = [], ?string $body = null, int $timeout = 25): array
    {
        if (!function_exists('curl_init')) {
            throw new ApiError(503, 'google_no_curl', 'إضافة cURL مش مفعّلة في PHP على الاستضافة. فعّلها من hPanel ← PHP Configuration.');
        }
        if (!self::sandbox() && !str_starts_with($url, 'https://')) {
            throw new ApiError(500, 'google_bad_url', 'عنوان غير آمن.');
        }
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_USERAGENT => 'CC-Admin/1.0 (google-integration)',
            CURLOPT_ENCODING => '',
        ]);
        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $errno = curl_errno($ch);
        if ($raw === false || $errno !== 0) {
            error_log('CC google request failed: curl errno ' . $errno);
            throw new ApiError(502, 'google_unreachable', 'الاستضافة مش قادرة توصل لـ Google دلوقتي. جرّب بعد شوية.');
        }
        $json = json_decode((string) $raw, true);
        return ['status' => $status, 'body' => (string) $raw, 'json' => is_array($json) ? $json : null];
    }

    /**
     * Turns a Google error response into an ApiError the screen can explain.
     * @param array{status:int,body:string,json:?array<string,mixed>} $res
     */
    private static function apiError(string $service, array $res): ApiError
    {
        $status = $res['status'];
        $err = is_array($res['json']['error'] ?? null) ? $res['json']['error'] : [];
        $message = is_string($err['message'] ?? null) ? $err['message'] : '';
        $gstatus = (string) ($err['status'] ?? '');
        $reason = (string) ($err['errors'][0]['reason'] ?? '');
        $activation = '';
        foreach ((array) ($err['details'] ?? []) as $detail) {
            $reason = $reason !== '' ? $reason : (string) ($detail['reason'] ?? '');
            $url = (string) ($detail['metadata']['activationUrl'] ?? '');
            if ($url !== '' && in_array((string) parse_url($url, PHP_URL_HOST), self::GOOGLE_HOSTS_FOR_LINKS, true) && str_starts_with($url, 'https://')) {
                $activation = $url;
            }
        }
        $names = ['gsc' => 'Search Console API', 'ga' => 'Google Analytics API', 'psi' => 'PageSpeed Insights API'];
        $name = $names[$service] ?? 'Google API';
        $extra = ['service' => $service, 'detail' => mb_substr($message, 0, 220)];

        if ($status === 401) {
            return new ApiError(409, 'google_reconnect', 'جلسة Google انتهت. اربط الحساب تاني.', $extra);
        }
        $disabled = $reason === 'SERVICE_DISABLED' || $reason === 'accessNotConfigured' || ($status === 403 && stripos($message, 'has not been used') !== false);
        if ($disabled) {
            return new ApiError(502, 'google_api_disabled', "خدمة {$name} مش مفعّلة في مشروع Google Cloud. فعّلها وجرّب تاني.", $extra + ['activationUrl' => $activation]);
        }
        if ($status === 429 || in_array($reason, ['rateLimitExceeded', 'quotaExceeded', 'userRateLimitExceeded', 'RATE_LIMIT_EXCEEDED'], true) || $gstatus === 'RESOURCE_EXHAUSTED') {
            return new ApiError(502, 'google_quota', 'Google بيقول إن عدد الطلبات عدّى الحد المسموح. جرّب بعد شوية.', $extra);
        }
        if ($status === 403) {
            $what = $service === 'gsc' ? 'الموقع ده في Search Console' : ($service === 'ga' ? 'الـproperty دي في Analytics' : 'الخدمة دي');
            return new ApiError(502, 'google_forbidden', "الحساب المربوط ما عندوش صلاحية على {$what}.", $extra);
        }
        if ($status === 404) {
            return new ApiError(502, 'google_not_found', 'Google مش لاقي المورد ده (اتحذف أو اختيارك اتغيّر). اختار تاني من القائمة.', $extra);
        }
        if ($status === 400) {
            return new ApiError(502, 'google_bad_request', 'Google رفض الطلب. لو اتكرر بلّغني.', $extra);
        }
        error_log("CC google {$service} HTTP {$status} {$gstatus} {$reason}");
        return new ApiError(502, 'google_api', 'Google رجّع خطأ غير متوقع. جرّب بعد شوية.', $extra);
    }

    /** @param array<string,mixed> $conn */
    private static function markReconnect(array &$conn): void
    {
        $conn['needsReconnect'] = true;
        unset($conn['access']);
        self::save($conn);
    }

    /** @param array<string,mixed> $conn */
    private static function accessToken(array &$conn, bool $forceRefresh = false): string
    {
        $now = time();
        if (!$forceRefresh && isset($conn['access'], $conn['expiresAt']) && (int) $conn['expiresAt'] > $now + 60) {
            $token = self::unseal((string) $conn['access']);
            if ($token !== null && $token !== '') {
                return $token;
            }
        }
        $refresh = self::unseal((string) ($conn['refresh'] ?? ''));
        if ($refresh === null || $refresh === '') {
            self::markReconnect($conn);
            throw new ApiError(409, 'google_reconnect', 'بيانات الربط مش مقروءة (اتغيّر سر الـOAuth أو بيانات قاعدة البيانات). اربط الحساب تاني.');
        }
        $res = self::request('POST', self::endpoint('token'), ['Content-Type: application/x-www-form-urlencoded', 'Accept: application/json'], http_build_query([
            'client_id' => self::clientId(),
            'client_secret' => self::clientSecret(),
            'refresh_token' => $refresh,
            'grant_type' => 'refresh_token',
        ]));
        $json = $res['json'] ?? [];
        if ($res['status'] === 200 && !empty($json['access_token'])) {
            $conn['access'] = self::seal((string) $json['access_token']);
            $conn['expiresAt'] = $now + max(120, (int) ($json['expires_in'] ?? 3300)) - 30;
            if (!empty($json['refresh_token'])) {
                $conn['refresh'] = self::seal((string) $json['refresh_token']);
            }
            unset($conn['needsReconnect']);
            self::save($conn);
            return (string) $json['access_token'];
        }
        $code = (string) ($json['error'] ?? '');
        if ($code === 'invalid_grant' || $code === 'unauthorized_client' || $code === 'invalid_client') {
            self::markReconnect($conn);
            throw new ApiError(409, 'google_reconnect', $code === 'invalid_client'
                ? 'بيانات الـOAuth في cc-data/admin/config.php غير صحيحة. راجع Client ID وClient secret.'
                : 'انتهت صلاحية ربط حساب Google (الإذن اتسحب أو التطبيق لسه في وضع Testing). اربط الحساب تاني.');
        }
        error_log('CC google token refresh failed: HTTP ' . $res['status'] . ' ' . $code);
        throw new ApiError(502, 'google_unreachable', 'تعذّر تجديد جلسة Google دلوقتي. جرّب بعد شوية.');
    }

    /**
     * Authorised JSON call. A 401 triggers one forced token refresh and a retry.
     * @param array<string,mixed> $conn @param array<string,mixed>|null $json @return array<string,mixed>
     */
    private static function api(array &$conn, string $service, string $method, string $url, ?array $json = null, int $timeout = 25): array
    {
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $headers = ['Authorization: Bearer ' . self::accessToken($conn, $attempt > 0), 'Accept: application/json'];
            $body = null;
            if ($json !== null) {
                $headers[] = 'Content-Type: application/json';
                $body = cc_json($json);
            }
            $res = self::request($method, $url, $headers, $body, $timeout);
            if ($res['status'] === 401 && $attempt === 0) {
                continue;
            }
            if ($res['status'] >= 200 && $res['status'] < 300) {
                return $res['json'] ?? [];
            }
            $error = self::apiError($service, $res);
            if ($error->errorCode === 'google_reconnect') {
                self::markReconnect($conn);
            }
            throw $error;
        }
        throw new ApiError(502, 'google_unreachable', 'تعذّر الاتصال بـ Google دلوقتي.');
    }

    /** @return array{code:string,message:string,activationUrl:?string} */
    private static function errorPayload(ApiError $e): array
    {
        $url = $e->extra['activationUrl'] ?? null;
        return ['code' => $e->errorCode, 'message' => $e->getMessage(), 'activationUrl' => is_string($url) && $url !== '' ? $url : null];
    }

    /* ───────────── connect / disconnect ───────────── */

    /** @return array<string,mixed> */
    public static function status(): array
    {
        $out = [
            'configured' => self::isConfigured(),
            'redirectUri' => self::redirectUri(),
            'siteHost' => self::siteHost(),
            'checks' => [
                'curl' => function_exists('curl_init'),
                'openssl' => extension_loaded('openssl') && in_array('aes-256-gcm', openssl_get_cipher_methods(), true),
                'https' => cc_is_https() || self::sandbox(),
            ],
            'psiKey' => trim((string) (self::cfg()['psi_key'] ?? '')) !== '',
            'connected' => false,
        ];
        $conn = self::isConfigured() ? self::load() : null;
        if ($conn === null) {
            return $out;
        }
        $by = isset($conn['connectedBy']) ? Db::value('SELECT name FROM users WHERE id = ?', [(int) $conn['connectedBy']]) : null;
        $scope = (string) ($conn['scope'] ?? '');
        return [
            'connected' => true,
            'needsReconnect' => !empty($conn['needsReconnect']),
            'account' => [
                'email' => (string) ($conn['email'] ?? ''),
                'connectedAt' => cc_iso((string) ($conn['connectedAt'] ?? '')),
                'connectedBy' => is_string($by) ? $by : null,
            ],
            'scopes' => ['gsc' => str_contains($scope, 'webmasters'), 'ga' => str_contains($scope, 'analytics')],
            'selection' => [
                'gscSite' => $conn['gscSite'] ?? null,
                'gaProperty' => $conn['gaProperty'] ?? null,
                'gaName' => $conn['gaName'] ?? null,
            ],
            'psiUrl' => self::psiTarget(),
        ] + $out;
    }

    /** Cheap flags for the dashboard payload (no network). @return array<string,mixed> */
    public static function flags(): array
    {
        if (!self::isConfigured()) {
            return ['configured' => false, 'connected' => false];
        }
        $conn = self::load();
        return [
            'configured' => true,
            'connected' => $conn !== null,
            'needsReconnect' => !empty($conn['needsReconnect']),
            'gsc' => !empty($conn['gscSite']),
            'ga' => !empty($conn['gaProperty']),
        ];
    }

    /** @param array<string,mixed> $actor @return array{url:string} */
    public static function beginConnect(array $actor): array
    {
        if (!self::isConfigured()) {
            throw new ApiError(503, 'google_not_configured', 'ضيف Client ID وClient secret في cc-data/admin/config.php الأول.');
        }
        if (!RateLimit::hit('google-connect:' . (int) $actor['id'], 10, 600)) {
            throw new ApiError(429, 'rate_limited', 'محاولات كتير — جرّب بعد شوية.');
        }
        $verifier = rtrim(strtr(base64_encode(random_bytes(48)), '+/', '-_'), '=');
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
        $state = cc_random_hex(24);
        $_SESSION['g_oauth'] = ['state' => $state, 'verifier' => $verifier, 'uid' => (int) $actor['id'], 'exp' => time() + self::STATE_TTL];
        $query = http_build_query([
            'client_id' => self::clientId(),
            'redirect_uri' => self::redirectUri(),
            'response_type' => 'code',
            'scope' => implode(' ', ['openid', 'email', self::SCOPE_GSC, self::SCOPE_GA]),
            'access_type' => 'offline',
            'prompt' => 'consent select_account',
            'state' => $state,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
        ], '', '&', PHP_QUERY_RFC3986);
        return ['url' => self::endpoint('auth') . '?' . $query];
    }

    /** Where Google sends the browser back to. Never returns: it ends with a redirect into the dashboard. */
    public static function finishConnect(): never
    {
        try {
            $query = self::completeConnect();
        } catch (Throwable $e) {
            error_log('CC google callback failed: ' . $e::class . ': ' . $e->getMessage());
            $query = ['error' => 'server'];
        }
        self::redirectBack($query);
    }

    /** @return array<string,string> the query string the dashboard page reads to show the outcome */
    private static function completeConnect(): array
    {
        $user = Auth::user();
        if ($user === null || $user['role'] !== 'admin') {
            return ['error' => 'session'];
        }
        $pending = $_SESSION['g_oauth'] ?? null;
        unset($_SESSION['g_oauth']); // single use, whatever happens next
        $state = Http::query('state');
        if (!is_array($pending) || (int) ($pending['exp'] ?? 0) < time() || (int) ($pending['uid'] ?? 0) !== (int) $user['id']
            || $state === '' || !hash_equals((string) ($pending['state'] ?? ''), $state)) {
            return ['error' => 'state'];
        }
        if (Http::query('error') !== '') {
            return ['error' => Http::query('error') === 'access_denied' ? 'denied' : 'google'];
        }
        $code = Http::query('code');
        if ($code === '' || strlen($code) > 2048 || !self::isConfigured()) {
            return ['error' => 'exchange'];
        }

        try {
            $res = self::request('POST', self::endpoint('token'), ['Content-Type: application/x-www-form-urlencoded', 'Accept: application/json'], http_build_query([
                'code' => $code,
                'client_id' => self::clientId(),
                'client_secret' => self::clientSecret(),
                'redirect_uri' => self::redirectUri(),
                'grant_type' => 'authorization_code',
                'code_verifier' => (string) $pending['verifier'],
            ]));
        } catch (ApiError) {
            return ['error' => 'unreachable'];
        }
        $json = $res['json'] ?? [];
        if ($res['status'] !== 200 || empty($json['access_token'])) {
            error_log('CC google code exchange failed: HTTP ' . $res['status'] . ' ' . (string) ($json['error'] ?? ''));
            return ['error' => ($json['error'] ?? '') === 'invalid_client' ? 'client' : 'exchange'];
        }
        if (empty($json['refresh_token'])) {
            return ['error' => 'norefresh'];
        }
        $scope = (string) ($json['scope'] ?? '');
        $hasGsc = str_contains($scope, 'webmasters');
        $hasGa = str_contains($scope, 'analytics');
        if (!$hasGsc && !$hasGa) {
            return ['error' => 'scope'];
        }

        $previous = self::load();
        $email = self::emailFromIdToken((string) ($json['id_token'] ?? ''));
        $keep = $previous !== null && $email !== '' && ($previous['email'] ?? '') === $email;
        $conn = [
            'v' => 1,
            'email' => $email,
            'scope' => $scope,
            'refresh' => self::seal((string) $json['refresh_token']),
            'access' => self::seal((string) $json['access_token']),
            'expiresAt' => time() + max(120, (int) ($json['expires_in'] ?? 3300)) - 30,
            'connectedAt' => cc_now(),
            'connectedBy' => (int) $user['id'],
        ];
        if ($keep) {
            foreach (['gscSite', 'gaProperty', 'gaName'] as $k) {
                if (isset($previous[$k])) {
                    $conn[$k] = $previous[$k];
                }
            }
        }
        self::save($conn);
        Audit::log((int) $user['id'], 'google_connect', null, null);

        try {
            self::autoSelect();
        } catch (Throwable $e) {
            error_log('CC google auto-select skipped: ' . $e->getMessage());
        }
        return ['connected' => '1'] + ($hasGsc && $hasGa ? [] : ['partial' => '1']);
    }

    /** @param array<string,string> $query */
    private static function redirectBack(array $query): never
    {
        $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/admin-api/index.php'));
        $base = rtrim(dirname(dirname($script)), '/');
        header('Location: ' . $base . '/admin/#/google' . ($query !== [] ? '?' . http_build_query($query) : ''), true, 302);
        exit;
    }

    private static function emailFromIdToken(string $idToken): string
    {
        $parts = explode('.', $idToken);
        if (count($parts) !== 3) {
            return '';
        }
        $payload = json_decode((string) base64_decode(strtr($parts[1], '-_', '+/'), true), true);
        // The token came straight from Google's token endpoint over TLS, so the signature isn't re-checked; audience and issuer still are.
        if (!is_array($payload) || ($payload['aud'] ?? '') !== self::clientId()
            || !in_array($payload['iss'] ?? '', ['https://accounts.google.com', 'accounts.google.com'], true)) {
            return '';
        }
        $email = (string) ($payload['email'] ?? '');
        return filter_var($email, FILTER_VALIDATE_EMAIL) ? strtolower($email) : '';
    }

    /** @param array<string,mixed> $actor */
    public static function disconnect(array $actor): void
    {
        $conn = self::load();
        if ($conn !== null) {
            $refresh = self::unseal((string) ($conn['refresh'] ?? ''));
            if ($refresh !== null && $refresh !== '') {
                try {
                    self::request('POST', self::endpoint('revoke'), ['Content-Type: application/x-www-form-urlencoded'], http_build_query(['token' => $refresh]), 10);
                } catch (Throwable) {
                    // revoking is best effort: the local copy goes either way, and the owner can also remove access from their Google account
                }
            }
        }
        Db::run('DELETE FROM globals WHERE k = ?', [self::KEY_CONN]);
        Db::run("DELETE FROM globals WHERE k LIKE ? ESCAPE '!'", [Db::likeEscape(self::CACHE_PREFIX) . '%']);
        Audit::log((int) $actor['id'], 'google_disconnect', null, null);
    }

    /* ───────────── which Search Console site / Analytics property ───────────── */

    /** @return array<string,mixed> */
    public static function properties(bool $force = false, bool $internal = false): array
    {
        @set_time_limit(60); // account lists = a handful of sequential Google calls
        $force = $force && ($internal || self::forceAllowed());
        $conn = self::requireConnection();
        $scope = (string) ($conn['scope'] ?? '');
        $wantGsc = str_contains($scope, 'webmasters');
        $wantGa = str_contains($scope, 'analytics');
        return self::cached('props|' . (string) ($conn['email'] ?? ''), 600, $force, function () use (&$conn, $wantGsc, $wantGa): array {
            $out = ['sites' => [], 'properties' => [], 'gscError' => null, 'gaError' => null];
            $host = self::siteHost();

            if ($wantGsc) {
                try {
                    $res = self::api($conn, 'gsc', 'GET', self::endpoint('gsc') . '/sites');
                    foreach ((array) ($res['siteEntry'] ?? []) as $entry) {
                        $url = (string) ($entry['siteUrl'] ?? '');
                        $perm = (string) ($entry['permissionLevel'] ?? '');
                        if ($url === '' || $perm === 'siteUnverifiedUser') {
                            continue;
                        }
                        $domain = str_starts_with($url, 'sc-domain:');
                        $h = $domain ? substr($url, 10) : (string) parse_url($url, PHP_URL_HOST);
                        $out['sites'][] = [
                            'siteUrl' => $url,
                            'permission' => $perm,
                            'domain' => $domain,
                            'match' => $host !== '' && preg_replace('/^www\./', '', strtolower($h)) === $host,
                            'label' => $domain ? 'دومين: ' . substr($url, 10) : $url,
                        ];
                    }
                    usort($out['sites'], static fn (array $a, array $b): int => [$b['match'], $b['domain']] <=> [$a['match'], $a['domain']]);
                } catch (ApiError $e) {
                    if ($e->errorCode === 'google_reconnect') {
                        throw $e;
                    }
                    $out['gscError'] = self::errorPayload($e);
                }
            } else {
                $out['gscError'] = ['code' => 'google_scope', 'message' => 'ما اتمنحتش صلاحية Search Console وقت الربط. اربط الحساب تاني وفعّلها.', 'activationUrl' => null];
            }

            if ($wantGa) {
                try {
                    $summaries = [];
                    $page = '';
                    for ($i = 0; $i < 5; $i++) {
                        $url = self::endpoint('gaadmin') . '/accountSummaries?pageSize=200' . ($page !== '' ? '&pageToken=' . rawurlencode($page) : '');
                        $res = self::api($conn, 'ga', 'GET', $url);
                        foreach ((array) ($res['accountSummaries'] ?? []) as $account) {
                            foreach ((array) ($account['propertySummaries'] ?? []) as $p) {
                                $id = (string) ($p['property'] ?? '');
                                if (preg_match('/^properties\/\d+$/', $id)) {
                                    $summaries[] = ['id' => $id, 'name' => (string) ($p['displayName'] ?? $id), 'account' => (string) ($account['displayName'] ?? ''), 'measurementIds' => [], 'uris' => [], 'match' => false];
                                }
                            }
                        }
                        $page = (string) ($res['nextPageToken'] ?? '');
                        if ($page === '') {
                            break;
                        }
                    }
                    // look at the data streams of a handful of properties to find the one that measures this site
                    $label = explode('.', $host)[0] ?? '';
                    usort($summaries, static fn (array $a, array $b): int => (int) (stripos($b['name'], $label) !== false) <=> (int) (stripos($a['name'], $label) !== false));
                    foreach (array_slice(array_keys($summaries), 0, 8) as $idx) {
                        try {
                            $streams = self::api($conn, 'ga', 'GET', self::endpoint('gaadmin') . '/' . $summaries[$idx]['id'] . '/dataStreams?pageSize=20');
                        } catch (ApiError $e) {
                            if ($e->errorCode === 'google_reconnect') {
                                throw $e;
                            }
                            continue;
                        }
                        foreach ((array) ($streams['dataStreams'] ?? []) as $stream) {
                            $web = $stream['webStreamData'] ?? null;
                            if (!is_array($web)) {
                                continue;
                            }
                            if (!empty($web['measurementId'])) {
                                $summaries[$idx]['measurementIds'][] = (string) $web['measurementId'];
                            }
                            $uri = (string) ($web['defaultUri'] ?? '');
                            if ($uri !== '') {
                                $summaries[$idx]['uris'][] = $uri;
                                $uh = preg_replace('/^www\./', '', strtolower((string) (parse_url(str_contains($uri, '//') ? $uri : '//' . $uri, PHP_URL_HOST) ?? '')));
                                if ($host !== '' && $uh === $host) {
                                    $summaries[$idx]['match'] = true;
                                }
                            }
                        }
                    }
                    usort($summaries, static fn (array $a, array $b): int => (int) $b['match'] <=> (int) $a['match']);
                    $out['properties'] = $summaries;
                } catch (ApiError $e) {
                    if ($e->errorCode === 'google_reconnect') {
                        throw $e;
                    }
                    $out['gaError'] = self::errorPayload($e);
                }
            } else {
                $out['gaError'] = ['code' => 'google_scope', 'message' => 'ما اتمنحتش صلاحية Analytics وقت الربط. اربط الحساب تاني وفعّلها.', 'activationUrl' => null];
            }
            return $out;
        });
    }

    /** First connection: pick the Search Console property and Analytics property that belong to this site. */
    private static function autoSelect(): void
    {
        $lists = self::properties(true, true);
        $conn = self::requireConnection();
        $changed = false;
        if (empty($conn['gscSite']) && $lists['sites'] !== []) {
            foreach ($lists['sites'] as $site) {
                if ($site['match']) {
                    $conn['gscSite'] = $site['siteUrl'];
                    $changed = true;
                    break;
                }
            }
        }
        if (empty($conn['gaProperty']) && $lists['properties'] !== []) {
            $pick = null;
            foreach ($lists['properties'] as $p) {
                if ($p['match']) {
                    $pick = $p;
                    break;
                }
            }
            if ($pick !== null) { // only a property whose web stream is this site: never guess among unrelated ones
                $conn['gaProperty'] = $pick['id'];
                $conn['gaName'] = $pick['name'];
                $changed = true;
            }
        }
        if ($changed) {
            self::save($conn);
        }
    }

    /** @param array<string,mixed> $input @param array<string,mixed> $actor @return array<string,mixed> */
    public static function select(array $input, array $actor): array
    {
        self::requireConnection();
        $lists = self::properties();
        $conn = self::requireConnection(); // properties() may have refreshed the token: start from the stored copy
        if (array_key_exists('gscSite', $input)) {
            $site = is_string($input['gscSite']) ? $input['gscSite'] : '';
            if ($site === '') {
                unset($conn['gscSite']);
            } elseif (in_array($site, array_column($lists['sites'], 'siteUrl'), true)) {
                $conn['gscSite'] = $site;
            } else {
                Http::fail(422, 'validation', 'الموقع ده مش ضمن مواقع حسابك في Search Console.');
            }
        }
        if (array_key_exists('gaProperty', $input)) {
            $prop = is_string($input['gaProperty']) ? $input['gaProperty'] : '';
            if ($prop === '') {
                unset($conn['gaProperty'], $conn['gaName']);
            } else {
                $found = null;
                foreach ($lists['properties'] as $p) {
                    if ($p['id'] === $prop) {
                        $found = $p;
                    }
                }
                if ($found === null) {
                    Http::fail(422, 'validation', 'الـproperty دي مش ضمن حسابك في Analytics.');
                }
                $conn['gaProperty'] = $found['id'];
                $conn['gaName'] = $found['name'];
            }
        }
        self::save($conn);
        Audit::log((int) $actor['id'], 'google_select', null, null);
        return self::status();
    }

    /* ───────────── reports ───────────── */

    /** @return array<string,mixed> */
    public static function report(string $section, int $days, string $strategy, bool $force): array
    {
        $conn = self::requireConnection();
        @set_time_limit($section === 'speed' ? 90 : 60); // a report is several sequential Google calls
        $force = $force && self::forceAllowed();
        $days = in_array($days, self::DAY_CHOICES, true) ? $days : 28;
        $strategy = $strategy === 'desktop' ? 'desktop' : 'mobile';
        switch ($section) {
            case 'search':
                $site = (string) ($conn['gscSite'] ?? '');
                if ($site === '') {
                    throw new ApiError(409, 'google_no_site', 'اختار موقع Search Console الأول.');
                }
                return self::cached("search|{$site}|{$days}", 6 * 3600, $force, function () use (&$conn, $site, $days): array {
                    return self::search($conn, $site, $days);
                });
            case 'sitemaps':
                $site = (string) ($conn['gscSite'] ?? '');
                if ($site === '') {
                    throw new ApiError(409, 'google_no_site', 'اختار موقع Search Console الأول.');
                }
                return self::cached("sitemaps|{$site}", 6 * 3600, $force, function () use (&$conn, $site): array {
                    return self::sitemaps($conn, $site);
                });
            case 'analytics':
                $property = (string) ($conn['gaProperty'] ?? '');
                if ($property === '') {
                    throw new ApiError(409, 'google_no_property', 'اختار property الـAnalytics الأول.');
                }
                return self::cached("analytics|{$property}|{$days}", 3600, $force, function () use (&$conn, $property, $days): array {
                    return self::analytics($conn, $property, $days);
                });
            case 'commerce':
                $property = (string) ($conn['gaProperty'] ?? '');
                if ($property === '') {
                    throw new ApiError(409, 'google_no_property', 'اختار property الـAnalytics الأول.');
                }
                return self::cached("commerce|{$property}|{$days}", 3600, $force, function () use (&$conn, $property, $days): array {
                    return self::commerceAnalytics($conn, $property, $days);
                });
            case 'speed':
                $target = self::psiTarget();
                return self::cached("speed|{$target}|{$strategy}", 12 * 3600, $force, function () use (&$conn, $target, $strategy): array {
                    return self::speed($conn, $target, $strategy);
                });
            default:
                throw new ApiError(400, 'bad_section', 'قسم غير معروف.');
        }
    }

    /** @param array<string,mixed> $conn @return array<string,mixed> */
    private static function search(array &$conn, string $site, int $days): array
    {
        // Search Console dates are Pacific time and settle about two days late.
        $endTs = time() - 8 * 3600 - 2 * 86400;
        $day = static fn (int $offset): string => gmdate('Y-m-d', $endTs - $offset * 86400);
        $start = $day($days - 1);
        $end = $day(0);
        $prevStart = $day(2 * $days - 1);
        $prevEnd = $day($days);
        $url = self::endpoint('gsc') . '/sites/' . rawurlencode($site) . '/searchAnalytics/query';
        $ask = static function (array $body) use (&$conn, $url): array {
            return (array) (self::api($conn, 'gsc', 'POST', $url, $body)['rows'] ?? []);
        };

        $byDate = [];
        foreach ($ask(['startDate' => $prevStart, 'endDate' => $end, 'dimensions' => ['date'], 'rowLimit' => 400]) as $row) {
            $byDate[(string) ($row['keys'][0] ?? '')] = $row;
        }
        $series = static function (string $from, int $n) use ($byDate): array {
            $out = [];
            $t0 = (int) strtotime($from . ' 00:00:00 UTC');
            for ($i = 0; $i < $n; $i++) {
                $d = gmdate('Y-m-d', $t0 + $i * 86400);
                $r = $byDate[$d] ?? [];
                $out[] = [
                    'd' => $d,
                    'clicks' => (int) round((float) ($r['clicks'] ?? 0)),
                    'impressions' => (int) round((float) ($r['impressions'] ?? 0)),
                    'ctr' => round((float) ($r['ctr'] ?? 0), 5),
                    'position' => round((float) ($r['position'] ?? 0), 2),
                ];
            }
            return $out;
        };
        $sum = static function (array $rows): array {
            $clicks = 0;
            $impr = 0;
            $weighted = 0.0;
            foreach ($rows as $r) {
                $clicks += $r['clicks'];
                $impr += $r['impressions'];
                $weighted += $r['position'] * $r['impressions'];
            }
            return ['clicks' => $clicks, 'impressions' => $impr, 'ctr' => $impr > 0 ? round($clicks / $impr, 5) : 0.0, 'position' => $impr > 0 ? round($weighted / $impr, 2) : 0.0];
        };
        $daily = $series($start, $days);
        $prevDaily = $series($prevStart, $days);

        $top = function (string $dimension, int $limit) use ($ask, $start, $end): array {
            $rows = [];
            foreach ($ask(['startDate' => $start, 'endDate' => $end, 'dimensions' => [$dimension], 'rowLimit' => $limit]) as $r) {
                $rows[] = [
                    'key' => (string) ($r['keys'][0] ?? ''),
                    'clicks' => (int) round((float) ($r['clicks'] ?? 0)),
                    'impressions' => (int) round((float) ($r['impressions'] ?? 0)),
                    'ctr' => round((float) ($r['ctr'] ?? 0), 5),
                    'position' => round((float) ($r['position'] ?? 0), 2),
                ];
            }
            return $rows;
        };

        return [
            'site' => $site,
            'range' => ['days' => $days, 'start' => $start, 'end' => $end, 'prevStart' => $prevStart, 'prevEnd' => $prevEnd],
            'totals' => $sum($daily),
            'prev' => $sum($prevDaily),
            'daily' => $daily,
            'prevDaily' => $prevDaily,
            // Google sorts by clicks and breaks ties arbitrarily; on a small site most rows have 0 clicks, so ask for enough
            // rows that the admin can re-sort by impressions and still see the real top of the list.
            'queries' => $top('query', 100),
            'pages' => $top('page', 100),
            'countries' => $top('country', 25),
            'devices' => $top('device', 3),
        ];
    }

    /** @param array<string,mixed> $conn @return array<string,mixed> */
    private static function sitemaps(array &$conn, string $site): array
    {
        $res = self::api($conn, 'gsc', 'GET', self::endpoint('gsc') . '/sites/' . rawurlencode($site) . '/sitemaps');
        $list = [];
        foreach ((array) ($res['sitemap'] ?? []) as $s) {
            $submitted = 0;
            foreach ((array) ($s['contents'] ?? []) as $c) {
                $submitted += (int) ($c['submitted'] ?? 0);
            }
            $list[] = [
                'path' => (string) ($s['path'] ?? ''),
                'lastSubmitted' => isset($s['lastSubmitted']) ? (string) $s['lastSubmitted'] : null,
                'lastDownloaded' => isset($s['lastDownloaded']) ? (string) $s['lastDownloaded'] : null,
                'pending' => !empty($s['isPending']),
                'errors' => (int) ($s['errors'] ?? 0),
                'warnings' => (int) ($s['warnings'] ?? 0),
                'submitted' => $submitted,
            ];
        }
        return ['site' => $site, 'sitemaps' => $list];
    }

    /** @param array<string,mixed> $conn @return array<string,mixed> */
    private static function analytics(array &$conn, string $property, int $days): array
    {
        $cur = ['startDate' => "{$days}daysAgo", 'endDate' => 'yesterday'];
        $prev = ['startDate' => (2 * $days) . 'daysAgo', 'endDate' => ($days + 1) . 'daysAgo'];
        $metric = static fn (string ...$names): array => array_map(static fn (string $n): array => ['name' => $n], $names);
        $dim = static fn (string $name): array => [['name' => $name]];
        $byMetricDesc = static fn (string $name): array => [['metric' => ['metricName' => $name], 'desc' => true]];

        $res = self::api($conn, 'ga', 'POST', self::endpoint('gadata') . '/' . $property . ':batchRunReports', ['requests' => [
            ['dateRanges' => [$cur, $prev], 'metrics' => $metric('activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration')],
            ['dateRanges' => [$cur], 'dimensions' => $dim('date'), 'metrics' => $metric('activeUsers', 'sessions', 'screenPageViews'), 'orderBys' => [['dimension' => ['dimensionName' => 'date']]], 'limit' => 400],
            ['dateRanges' => [$cur], 'dimensions' => $dim('sessionDefaultChannelGroup'), 'metrics' => $metric('sessions', 'activeUsers'), 'orderBys' => $byMetricDesc('sessions'), 'limit' => 8],
            ['dateRanges' => [$cur], 'dimensions' => $dim('pagePath'), 'metrics' => $metric('screenPageViews', 'activeUsers'), 'orderBys' => $byMetricDesc('screenPageViews'), 'limit' => 10],
            ['dateRanges' => [$cur], 'dimensions' => $dim('deviceCategory'), 'metrics' => $metric('sessions'), 'orderBys' => $byMetricDesc('sessions'), 'limit' => 5],
        ]], 40);
        $reports = (array) ($res['reports'] ?? []);

        $num = static fn (mixed $row, int $i): float => (float) ($row['metricValues'][$i]['value'] ?? 0);
        $totals = static function (string $range) use ($reports, $num): array {
            foreach ((array) ($reports[0]['rows'] ?? []) as $row) {
                if (($row['dimensionValues'][0]['value'] ?? '') === $range) {
                    return [
                        'users' => (int) round($num($row, 0)), 'newUsers' => (int) round($num($row, 1)), 'sessions' => (int) round($num($row, 2)),
                        'views' => (int) round($num($row, 3)), 'engagementRate' => round($num($row, 4), 4), 'avgSeconds' => (int) round($num($row, 5)),
                    ];
                }
            }
            return ['users' => 0, 'newUsers' => 0, 'sessions' => 0, 'views' => 0, 'engagementRate' => 0.0, 'avgSeconds' => 0];
        };

        $daily = [];
        foreach ((array) ($reports[1]['rows'] ?? []) as $row) {
            $raw = (string) ($row['dimensionValues'][0]['value'] ?? '');
            if (!preg_match('/^(\d{4})(\d{2})(\d{2})$/', $raw, $m)) {
                continue;
            }
            $daily[] = ['d' => "{$m[1]}-{$m[2]}-{$m[3]}", 'users' => (int) round($num($row, 0)), 'sessions' => (int) round($num($row, 1)), 'views' => (int) round($num($row, 2))];
        }
        $rows = static function (int $idx, int $metricIdx) use ($reports, $num): array {
            $out = [];
            foreach ((array) ($reports[$idx]['rows'] ?? []) as $row) {
                $out[] = ['key' => (string) ($row['dimensionValues'][0]['value'] ?? ''), 'value' => (int) round($num($row, $metricIdx)), 'users' => (int) round($num($row, 1))];
            }
            return $out;
        };

        return [
            'property' => $property,
            'range' => ['days' => $days],
            'totals' => $totals('date_range_0'),
            'prev' => $totals('date_range_1'),
            'daily' => $daily,
            'channels' => $rows(2, 0),
            'pages' => $rows(3, 0),
            'devices' => $rows(4, 0),
        ];
    }

    /** GA4 acquisition and storefront events; purchase here means created, not delivered/paid. */
    private static function commerceAnalytics(array &$conn, string $property, int $days): array
    {
        $range = ['startDate' => "{$days}daysAgo", 'endDate' => 'yesterday'];
        $metric = static fn (string ...$names): array => array_map(static fn (string $n): array => ['name' => $n], $names);
        $res = self::api($conn, 'ga', 'POST', self::endpoint('gadata') . '/' . $property . ':batchRunReports', ['requests' => [
            ['dateRanges' => [$range], 'metrics' => $metric('activeUsers', 'sessions', 'screenPageViews')],
            ['dateRanges' => [$range], 'dimensions' => [['name' => 'eventName']], 'metrics' => $metric('eventCount'), 'limit' => 100],
            ['dateRanges' => [$range], 'dimensions' => [['name' => 'itemId'], ['name' => 'itemName']],
                'metrics' => $metric('itemViewEvents', 'addToCarts', 'ecommercePurchases', 'itemRevenue'), 'limit' => 100],
        ]], 40);
        $reports = (array) ($res['reports'] ?? []);
        $number = static fn (array $row, int $i): float => (float) ($row['metricValues'][$i]['value'] ?? 0);
        $totalRow = (array) ($reports[0]['rows'][0] ?? []);
        $events = [];
        foreach ((array) ($reports[1]['rows'] ?? []) as $row) {
            $events[(string) ($row['dimensionValues'][0]['value'] ?? '')] = (int) round($number($row, 0));
        }
        $products = [];
        foreach ((array) ($reports[2]['rows'] ?? []) as $row) {
            $id = (string) ($row['dimensionValues'][0]['value'] ?? '');
            if ($id === '' || $id === '(not set)') continue;
            $products[] = ['key' => $id, 'name' => (string) ($row['dimensionValues'][1]['value'] ?? $id),
                'views' => (int) round($number($row, 0)), 'carts' => (int) round($number($row, 1)),
                'purchasesCreated' => (int) round($number($row, 2)), 'gaRevenueCreated' => round($number($row, 3), 2)];
        }
        return ['property' => $property, 'range' => ['days' => $days],
            'totals' => ['users' => (int) round($number($totalRow, 0)), 'sessions' => (int) round($number($totalRow, 1)),
                'views' => (int) round($number($totalRow, 2))],
            'events' => $events, 'products' => $products,
            'definition' => 'GA4 purchase هو إنشاء الطلب من المتصفح؛ الإيراد الفعلي والتسليم والتحصيل من تقرير المتجر المحلي فقط.'];
    }

    private static function psiTarget(): string
    {
        $fixed = self::cfg()['psi_url'] ?? '';
        return is_string($fixed) && str_starts_with($fixed, 'http') ? $fixed : self::siteOrigin() . '/ar';
    }

    /** @param array<string,mixed> $conn @return array<string,mixed> */
    private static function speed(array &$conn, string $target, string $strategy): array
    {
        @set_time_limit(90);
        $query = http_build_query(['url' => $target, 'strategy' => strtoupper($strategy), 'locale' => 'ar'])
            . '&category=PERFORMANCE&category=ACCESSIBILITY&category=BEST_PRACTICES&category=SEO';
        $apiKey = trim((string) (self::cfg()['psi_key'] ?? ''));
        if ($apiKey !== '') {
            $query .= '&key=' . rawurlencode($apiKey);
        }
        $url = self::endpoint('psi') . '?' . $query;
        $headers = ['Accept: application/json'];
        if ($apiKey === '') {
            $headers[] = 'Authorization: Bearer ' . self::accessToken($conn);
        }
        $res = self::request('GET', $url, $headers, null, 75);
        if ($res['status'] !== 200 || $res['json'] === null) {
            throw self::apiError('psi', $res);
        }
        $j = $res['json'];
        $lh = (array) ($j['lighthouseResult'] ?? []);
        $score = static fn (string $id): ?int => isset($lh['categories'][$id]['score']) && is_numeric($lh['categories'][$id]['score']) ? (int) round(((float) $lh['categories'][$id]['score']) * 100) : null;
        $lab = static fn (string $id): ?float => isset($lh['audits'][$id]['numericValue']) && is_numeric($lh['audits'][$id]['numericValue']) ? round((float) $lh['audits'][$id]['numericValue'], 3) : null;

        $field = [];
        foreach (['LARGEST_CONTENTFUL_PAINT_MS' => 'lcp', 'CUMULATIVE_LAYOUT_SHIFT_SCORE' => 'cls', 'INTERACTION_TO_NEXT_PAINT' => 'inp', 'FIRST_CONTENTFUL_PAINT_MS' => 'fcp'] as $apiName => $name) {
            $m = $j['loadingExperience']['metrics'][$apiName] ?? null;
            if (is_array($m) && isset($m['percentile'])) {
                $p = (float) $m['percentile'];
                $field[$name] = ['p75' => $name === 'cls' ? round($p / 100, 3) : $p, 'category' => (string) ($m['category'] ?? '')];
            }
        }

        // What would make the page faster. Older Lighthouse reports list "opportunities" (details.overallSavingsMs); newer ones
        // list "insights" that carry metricSavings instead. Both are read, but only the audits the report itself shows
        // (the legacy twins of an insight are marked "hidden" in the category) and only the ones that failed.
        $visible = null;
        foreach ((array) ($lh['categories']['performance']['auditRefs'] ?? []) as $ref) {
            if (is_array($ref) && isset($ref['id']) && ($ref['group'] ?? '') !== 'hidden') {
                $visible[(string) $ref['id']] = true;
            }
        }
        $issues = [];
        $seen = [];
        foreach ((array) ($lh['audits'] ?? []) as $id => $audit) {
            if (!is_array($audit) || ($visible !== null && !isset($visible[(string) $id]))) {
                continue;
            }
            $auditScore = $audit['score'] ?? null; // not $score: that name is the category-score closure above
            if (is_numeric($auditScore) && (float) $auditScore >= 0.9) {
                continue;
            }
            if (in_array((string) ($audit['scoreDisplayMode'] ?? ''), ['notApplicable', 'manual', 'error'], true)) {
                continue;
            }
            $savings = (float) (is_array($audit['details'] ?? null) ? ($audit['details']['overallSavingsMs'] ?? 0) : 0);
            if ($savings <= 0 && is_array($audit['metricSavings'] ?? null)) {
                foreach (['LCP', 'FCP'] as $metric) { // load-time metrics only: CLS is a score and INP is not a load saving
                    $savings = max($savings, (float) ($audit['metricSavings'][$metric] ?? 0));
                }
            }
            $title = trim((string) ($audit['title'] ?? ''));
            if ($savings < 100 || $title === '' || isset($seen[$title])) {
                continue;
            }
            $seen[$title] = true;
            $issues[] = ['title' => mb_substr($title, 0, 120), 'savingsMs' => (int) round($savings)];
        }
        usort($issues, static fn (array $a, array $b): int => $b['savingsMs'] <=> $a['savingsMs']);

        return [
            'url' => $target,
            'strategy' => $strategy,
            'scores' => ['performance' => $score('performance'), 'accessibility' => $score('accessibility'), 'bestPractices' => $score('best-practices'), 'seo' => $score('seo')],
            'lab' => [
                'lcp' => $lab('largest-contentful-paint'), 'cls' => $lab('cumulative-layout-shift'), 'tbt' => $lab('total-blocking-time'),
                'fcp' => $lab('first-contentful-paint'), 'si' => $lab('speed-index'),
            ],
            'field' => $field,
            'fieldOverall' => isset($j['loadingExperience']['overall_category']) ? (string) $j['loadingExperience']['overall_category'] : null,
            'issues' => array_slice($issues, 0, 5),
            'analysedAt' => isset($j['analysisUTCTimestamp']) ? (string) $j['analysisUTCTimestamp'] : null,
        ];
    }
}
