<?php
// Test-only PHP development server. Never registered in the Laravel routes.
if ($_SERVER['HTTP_HOST'] !== '127.0.0.1:18080' || getenv('APP_ENV') !== 'testing') {
    http_response_code(403);
    exit;
}
$root = dirname(__DIR__, 2);
if (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) === '/paytaro-qr/pay.php') {
    // The test PHP server must never resolve the provider's public API.
    if (getenv('P12_USER') !== '1') {
        http_response_code(404);
        exit;
    }
    define('PAYTARO_QR_API', 'http://test-gateway/__e2e/paytaro');
    $_SERVER['SCRIPT_NAME'] = '/paytaro-qr/pay.php';
    require $root . '/public/paytaro-qr/pay.php';
    return true;
}
// Opt in per browser context. PHP rebuilds $_SERVER for each request.
if (($_SERVER['HTTP_X_E2E_PANEL_LANGUAGE'] ?? '') === 'enabled') {
    $_SERVER['PANEL_LANGUAGE_ENABLED'] = 'true';
    // Saving a site setting rebuilds the Laravel cache. Isolate the opt-in
    // browser's feature flag from the rollback tests sharing this server.
    $_SERVER['APP_CONFIG_CACHE'] = $root . '/bootstrap/cache/e2e-language.php';
}
if (($_SERVER['HTTP_X_E2E_PANEL_TIME'] ?? '') === 'enabled') {
    $_SERVER['PANEL_DISPLAY_TIME_ENABLED'] = 'true';
    $mode = isset($_SERVER['PANEL_LANGUAGE_ENABLED']) && $_SERVER['PANEL_LANGUAGE_ENABLED'] === 'true' ? 'both' : 'time';
    $_SERVER['APP_CONFIG_CACHE'] = $root . '/bootstrap/cache/e2e-' . $mode . '.php';
}
if (($_SERVER['HTTP_X_E2E_PANEL_ACCOUNT'] ?? '') === 'enabled') {
    $_SERVER['PANEL_ACCOUNT_PREFERENCES_ENABLED'] = 'true';
    $features = (isset($_SERVER['PANEL_LANGUAGE_ENABLED']) ? '-language' : '') .
        (isset($_SERVER['PANEL_DISPLAY_TIME_ENABLED']) ? '-time' : '');
    $_SERVER['APP_CONFIG_CACHE'] = $root . '/bootstrap/cache/e2e-account' . $features . '.php';
}
$mailPreview = preg_match('~^/__e2e/mail/(default|classic)/(en-US|fa-IR|zh-CN|ru-RU)/(mailLogin|verify|notify|remindTraffic|remindExpire)$~D',
    $_SERVER['REQUEST_URI'], $sample);
if (($_SERVER['REQUEST_URI'] === '/__e2e' || $mailPreview) && $_SERVER['REQUEST_METHOD'] === 'GET') {
    require $root . '/vendor/autoload.php';
    $app = require $root . '/bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    require __DIR__ . '/guard.php';
    assertTestStack();
    if ($mailPreview) {
        [, $theme, $locale, $kind] = $sample;
        app()->setLocale($locale);
        $context = App\Support\NotificationContext::restore([
            'locale' => $locale, 'timeZone' => 'Asia/Tehran', 'hourCycle' => 'h12',
        ]);
        echo view("mail.$theme.$kind", [
            'name' => 'V2Board', 'url' => 'https://panel.example.test',
            'link' => 'https://panel.example.test/#/login?token=Example_123&from=message',
            'code' => '012345', 'content' => "Sample ticket #42\nOriginal text <test> & :name",
            'expiry' => $kind === 'remindTraffic' ? null : $context->instant(1797627600),
        ])->render();
        exit;
    }
    header('Content-Type: application/json');
    echo json_encode([
        'run' => getenv('E2E_RUN'),
        'siteName' => (require $root . '/config/v2board.php')['app_name'] ?? 'V2Board',
        'effectiveName' => config('v2board.app_name', 'V2Board'),
        'plans' => DB::table('v2_plan')->orderBy('sort')->pluck('name'),
        'users' => DB::table('v2_user')->orderBy('id')->get([
            'plan_id', 'group_id', 'transfer_enable', 'device_limit', 'speed_limit'
        ]),
    ], JSON_THROW_ON_ERROR);
    exit;
}
return require $root . '/server.php';
