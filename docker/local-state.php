<?php
// Read-only checks for the local runtime and startup tests. Do not output keys, tokens or panel URLs.
use App\Utils\CacheKey;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Laravel\Horizon\Contracts\MasterSupervisorRepository;

require __DIR__ . '/../vendor/autoload.php';
$app = require __DIR__ . '/../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
if (!$app->environment('local') || config('app.url') !== 'http://127.0.0.1:8080'
    || config('database.connections.mysql.host') !== 'mysql'
    || config('database.redis.default.host') !== 'redis' || config('database.redis.cache.host') !== 'redis'
    || config('cache.default') !== 'redis' || config('queue.default') !== 'redis' || !config('app.key')) {
    throw new RuntimeException('Expected the local Compose installation.');
}

$queues = config('horizon.environments.local.V2board.queue');
$jobs = 0;
foreach (array_unique([...$queues, config('queue.connections.redis.queue')]) as $queue) {
    $jobs += Queue::size($queue);
}
if (in_array('--panels', $argv, true)) {
    $admin = config('v2board.secure_path', config('v2board.frontend_admin_path', hash('crc32b', config('app.key'))));
    foreach (['user' => '/', 'admin' => '/' . $admin] as $panel => $path) {
        $request = curl_init('http://web' . $path);
        curl_setopt_array($request, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => ['Host: 127.0.0.1:8080'],
        ]);
        $body = curl_exec($request);
        if (curl_getinfo($request, CURLINFO_RESPONSE_CODE) !== 200 || !$body || !str_contains($body, 'umi.js')) {
            throw new RuntimeException("Expected the default $panel entry.");
        }
    }
}
$shared = [
    config('app.key'), config('app.name'), config('frontend'), config('v2board'), config('theme'),
    config('database.connections.mysql.database'), config('database.redis.options.prefix'),
    config('database.redis.default.database'), config('database.redis.cache.database'),
    Cache::getStore()->getPrefix(), config('session.cookie'), config('horizon.prefix'), $queues,
];
echo json_encode([
    'version' => $app->version(),
    'settings' => hash('sha256', serialize($shared)),
    'masters' => count(app(MasterSupervisorRepository::class)->all()),
    'jobs' => $jobs,
    'heartbeat' => (int) Cache::get(CacheKey::get('SCHEDULE_LAST_CHECK_AT', null)),
    'users' => DB::table('v2_user')->count(),
    'orders' => DB::table('v2_order')->count(),
    'balance' => (int) DB::table('v2_user')->sum('balance'),
], JSON_THROW_ON_ERROR);
