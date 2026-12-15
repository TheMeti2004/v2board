<?php
// Test-only PHP development server. Never registered in the Laravel routes.
if ($_SERVER['HTTP_HOST'] !== '127.0.0.1:18080' || getenv('APP_ENV') !== 'testing') {
    http_response_code(403);
    exit;
}
$root = dirname(__DIR__, 2);
if ($_SERVER['REQUEST_URI'] === '/__e2e' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    require $root . '/vendor/autoload.php';
    $app = require $root . '/bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    require __DIR__ . '/guard.php';
    assertTestStack();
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
