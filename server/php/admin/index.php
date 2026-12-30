<?php
declare(strict_types=1);

/**
 * Studio admin API, one entry point with query-string routing (?r=…), so it needs no rewrite rules.
 *
 *   session login login_2fa logout setup_request setup meta dashboard
 *   twofa_status twofa_setup twofa_enable twofa_disable twofa_recovery   (the signed-in account's own second factor)
 *   user_2fa_reset                    (admin only: clear a colleague's second factor after a lost phone)
 *   list doc save delete options global global_save upload media_file
 *   lead_action lead_project leads_csv                                   (admin only)
 *   users user_save user_delete                                          (admin only)
 *   google_*                          (admin only; read-only Search Console / Analytics / PageSpeed)
 *
 * Deployed by build.sh to /admin-api/. All data lives in cc-data/admin/, next to the public folder.
 */

require_once __DIR__ . '/lib/bootstrap.php';
foreach (['Http', 'Db', 'Auth', 'TwoFactor', 'Sanitizer', 'Validator', 'Store', 'Leads', 'Insights', 'Google', 'Upload', 'Users'] as $lib) {
    require_once __DIR__ . "/lib/{$lib}.php";
}

Http::sendHeaders();

try {
    $route = Http::query('r');
    Auth::start();
    $isWrite = Http::method() !== 'GET' && Http::method() !== 'HEAD';
    if ($isWrite) {
        Http::requireSameOrigin();
        Auth::requireCsrf();
    }

    switch ($route) {
        case 'session':
            Http::requireMethod('GET');
            $sessionUser = Auth::user();
            Http::json([
                'user' => $sessionUser,
                'csrf' => Auth::csrfToken(),
                'setupRequired' => Users::count() === 0,
                // a correct password is waiting for its code (the page was reloaded between the two steps)
                'twoFactorPending' => $sessionUser === null && Auth::twoFactorPending(),
                'twoFactor' => $sessionUser !== null ? TwoFactor::status((int) $sessionUser['id']) : null,
            ]);

        case 'login':
            Http::requireMethod('POST');
            $in = Http::body();
            $user = Auth::login((string) ($in['email'] ?? ''), (string) ($in['password'] ?? ''));
            Http::json([
                'user' => $user,
                'csrf' => Auth::csrfToken(),
                'twoFactorRequired' => $user === null,
                'twoFactor' => $user !== null ? TwoFactor::status((int) $user['id']) : null,
            ]);

        case 'login_2fa':
            Http::requireMethod('POST');
            $in = Http::body();
            $user = Auth::loginSecondFactor(is_string($in['code'] ?? null) ? (string) $in['code'] : '');
            Http::json(['user' => $user, 'csrf' => Auth::csrfToken(), 'twoFactor' => TwoFactor::status((int) $user['id'])]);

        case 'twofa_status':
            Http::requireMethod('GET');
            Http::json(TwoFactor::status((int) Auth::requireSignedIn()['id']));

        case 'twofa_setup':
            Http::requireMethod('POST');
            Http::json(TwoFactor::beginSetup(Auth::requireSignedIn()));

        case 'twofa_enable':
            Http::requireMethod('POST');
            $in = Http::body();
            Http::json(TwoFactor::enable(Auth::requireSignedIn(), is_string($in['code'] ?? null) ? (string) $in['code'] : ''), 201);

        case 'twofa_disable':
            Http::requireMethod('POST');
            $in = Http::body();
            TwoFactor::disable(Auth::requireSignedIn(), is_string($in['password'] ?? null) ? (string) $in['password'] : '',
                is_string($in['code'] ?? null) ? (string) $in['code'] : '');
            Http::json(['ok' => true]);

        case 'twofa_recovery':
            Http::requireMethod('POST');
            $in = Http::body();
            Http::json(['ok' => true, 'recoveryCodes' => TwoFactor::regenerateRecovery(Auth::requireSignedIn(),
                is_string($in['password'] ?? null) ? (string) $in['password'] : '', is_string($in['code'] ?? null) ? (string) $in['code'] : '')]);

        case 'user_2fa_reset':
            Http::requireMethod('POST');
            $actor = Auth::requireAdmin();
            TwoFactor::resetFor(Http::queryInt('id', 0, 1, PHP_INT_MAX), $actor);
            Http::json(['ok' => true]);

        case 'logout':
            Http::requireMethod('POST');
            Auth::logout();
            Http::json(['ok' => true]);

        case 'setup_request':
            Http::requireMethod('POST');
            Http::json(Users::requestSetup());

        case 'setup':
            Http::requireMethod('POST');
            Users::setup(Http::body());
            Http::json(['ok' => true], 201);

        case 'meta':
            Http::requireMethod('GET');
            $viewer = Auth::requireUser();
            $schema = cc_schema();
            $keep = static fn (array $cfg): bool => empty($cfg['adminOnly']) || $viewer['role'] === 'admin';
            Http::json([
                'collections' => array_filter($schema['collections'], $keep),
                'globals' => array_filter($schema['globals'], $keep),
                'currency' => ((array) Store::getGlobal('studio-settings')['data'])['currency'] ?? 'usd',
            ]);

        case 'dashboard':
            Http::requireMethod('GET');
            Http::json(Store::dashboard(Auth::requireUser()));

        case 'list':
            Http::requireMethod('GET');
            Store::requireAccess(Http::query('c'), Auth::requireUser());
            Leads::sync();
            Http::json(Store::list(
                Http::query('c'),
                Http::queryInt('page', 1, 1, 100000),
                trim(Http::query('q')),
                Http::query('status'),
                Http::query('sort', 'updated')
            ));

        case 'options':
            Http::requireMethod('GET');
            Store::requireAccess(Http::query('c'), Auth::requireUser());
            Http::json(['options' => Store::options(Http::query('c'))]);

        case 'doc':
            Http::requireMethod('GET');
            $collection = Http::query('c');
            Store::requireAccess($collection, Auth::requireUser());
            $document = Store::get($collection, Http::queryInt('id', 0, 0, PHP_INT_MAX));
            Http::json($collection === 'leads' ? Leads::present($document) : $document);

        case 'save':
            Http::requireMethod('POST');
            $user = Auth::requireUser();
            $slug = Http::query('c');
            Store::requireAccess($slug, $user);
            $id = Http::queryInt('id', 0, 0, PHP_INT_MAX);
            if ($slug === 'media' && $id === 0) {
                Http::fail(400, 'use_upload', 'ملفات الوسائط تُضاف عبر الرفع.');
            }
            Http::json(Store::save($slug, $id > 0 ? $id : null, Http::body(), $user), $id > 0 ? 200 : 201);

        case 'delete':
            Http::requireMethod('POST');
            $user = Auth::requireUser();
            $slug = Http::query('c');
            Store::requireAccess($slug, $user);
            Store::delete($slug, Http::queryInt('id', 0, 1, PHP_INT_MAX), $user);
            Http::json(['ok' => true]);

        case 'lead_action':
            Http::requireMethod('POST');
            Http::json(Leads::action(Http::queryInt('id', 0, 1, PHP_INT_MAX), Http::body(), Auth::requireAdmin()));

        case 'lead_project':
            Http::requireMethod('POST');
            Http::json(Leads::makeProject(Http::queryInt('id', 0, 1, PHP_INT_MAX), Auth::requireAdmin()), 201);

        case 'leads_csv':
            Http::requireMethod('GET');
            $csvUser = Auth::requireAdmin();
            Audit::log((int) $csvUser['id'], 'export-leads', 'leads', null);
            $csv = Leads::csv();
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="leads-' . gmdate('Ymd-His') . '.csv"');
            echo $csv;
            exit;

        case 'google_status':
            Http::requireMethod('GET');
            Auth::requireAdmin();
            Http::json(Google::status());

        case 'google_connect':
            Http::requireMethod('POST');
            Http::json(Google::beginConnect(Auth::requireAdmin()));

        case 'google_callback':
            // Google sends the browser back here (a plain GET, so no CSRF header is possible): the one-time `state`
            // stored in this admin's session, PKCE and the admin check inside finishConnect() are what protect it.
            Http::requireMethod('GET');
            Google::finishConnect();

        case 'google_disconnect':
            Http::requireMethod('POST');
            $actor = Auth::requireAdmin();
            Google::disconnect($actor);
            Http::json(['ok' => true]);

        case 'google_properties':
            Http::requireMethod('GET');
            Auth::requireAdmin();
            session_write_close(); // network calls below can take seconds: don't hold the session lock meanwhile
            Http::json(Google::properties(Http::query('refresh') === '1'));

        case 'google_select':
            Http::requireMethod('POST');
            $actor = Auth::requireAdmin();
            session_write_close();
            Http::json(Google::select(Http::body(), $actor));

        case 'google_report':
            Http::requireMethod('GET');
            Auth::requireAdmin();
            session_write_close();
            Http::json(Google::report(
                Http::query('section'),
                Http::queryInt('days', 28, 1, 365),
                Http::query('strategy', 'mobile'),
                Http::query('refresh') === '1'
            ));

        case 'global':
            Http::requireMethod('GET');
            Store::requireAccess(Http::query('k'), Auth::requireUser(), true);
            Http::json(Store::getGlobal(Http::query('k')));

        case 'global_save':
            Http::requireMethod('POST');
            $user = Auth::requireUser();
            Store::requireAccess(Http::query('k'), $user, true);
            Http::json(Store::saveGlobal(Http::query('k'), Http::body(), $user));

        case 'upload':
            Http::requireMethod('POST');
            $user = Auth::requireUser();
            Http::json(Upload::handle($user), 201);

        case 'media_file':
            Http::requireMethod('GET');
            Auth::requireUser();
            session_write_close();
            Upload::stream(Http::query('p'));

        case 'users':
            Http::requireMethod('GET');
            Auth::requireAdmin();
            Http::json(['users' => Users::list()]);

        case 'user_save':
            Http::requireMethod('POST');
            $actor = Auth::requireAdmin();
            $id = Http::queryInt('id', 0, 0, PHP_INT_MAX);
            Http::json(Users::save($id > 0 ? $id : null, Http::body(), $actor), $id > 0 ? 200 : 201);

        case 'user_delete':
            Http::requireMethod('POST');
            $actor = Auth::requireAdmin();
            Users::delete(Http::queryInt('id', 0, 1, PHP_INT_MAX), $actor);
            Http::json(['ok' => true]);

        default:
            Http::fail(404, 'unknown_route', 'المسار غير موجود.');
    }
} catch (ApiError $e) {
    http_response_code($e->status);
    echo cc_json(['error' => ['code' => $e->errorCode, 'message' => $e->getMessage()] + $e->extra]);
} catch (PDOException $e) {
    error_log('CC admin DB error: ' . $e->getMessage());
    http_response_code(500);
    echo cc_json(['error' => ['code' => 'server_error', 'message' => 'حدث خطأ في الخادم.']]);
} catch (Throwable $e) {
    error_log('CC admin error: ' . $e::class . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    http_response_code(500);
    echo cc_json(['error' => ['code' => 'server_error', 'message' => 'حدث خطأ في الخادم.']]);
}
