<?php
// This file is mounted only inside the private release rehearsal.
if (getenv('APP_ENV') !== 'testing' || !in_array(getenv('TRIAL_PORT'), ['18080','18081','18082'], true)
    || $_SERVER['HTTP_HOST'] !== '127.0.0.1:' . getenv('TRIAL_PORT')) {
    http_response_code(403);
    exit;
}
$dir = dirname($_SERVER['RELEASE_ROOT']);
chdir($dir);
try {
    require 'vendor/autoload.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    require getenv('TRIAL_P11') === '1' ? '/tool/guard.php' : 'tests/e2e/guard.php';
    assertTestStack();
    header('Content-Type: application/json');
    echo json_encode([
        'run' => getenv('E2E_RUN'),
        'revision' => basename($dir),
        'php' => PHP_VERSION,
        'sapi' => PHP_SAPI,
        'framework' => $app->version(),
        'calendar' => config('app.timezone'),
        'cached' => $app->configurationIsCached() && config('view.compiled') === "$dir/bootstrap/cache/views",
        'plans' => DB::table('v2_plan')->pluck('name'),
        'users' => DB::table('v2_user')->pluck('id'),
    ], JSON_THROW_ON_ERROR);
} catch (Throwable $e) {
    $error = get_class($e) . ' at ' . basename($e->getFile()) . ':' . $e->getLine();
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode(['trialError' => $error], JSON_THROW_ON_ERROR);
    exit(1);
}
