<?php
// This file is mounted only inside the private release rehearsal.
if (getenv('APP_ENV') !== 'testing' || $_SERVER['HTTP_HOST'] !== '127.0.0.1:18080') {
    http_response_code(403);
    exit;
}
$dir = dirname($_SERVER['RELEASE_ROOT']);
chdir($dir);
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
require 'tests/e2e/guard.php';
assertTestStack();
header('Content-Type: application/json');
echo json_encode([
    'run' => getenv('E2E_RUN'),
    'revision' => basename($dir),
    'php' => PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION,
    'sapi' => PHP_SAPI,
    'framework' => $app->version(),
    'cached' => $app->configurationIsCached() && config('view.compiled') === "$dir/bootstrap/cache/views",
    'plans' => DB::table('v2_plan')->pluck('name'),
    'users' => DB::table('v2_user')->pluck('id'),
], JSON_THROW_ON_ERROR);
