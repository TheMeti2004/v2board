<?php

require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
require __DIR__ . '/guard.php';
assertTestStack();
foreach ([
    'app.env' => 'local',
    'app.url' => 'http://127.0.0.1:8080',
    'database.connections.mysql.host' => 'mysql',
    'database.connections.mysql.database' => 'v2board',
    'database.redis.default.host' => 'redis',
    'queue.connections.redis.queue' => 'default',
] as $key => $unsafe) {
    $old = config($key);
    config([$key => $unsafe]);
    try {
        assertTestStack();
        throw new LogicException('Guard accepted ' . $key);
    } catch (RuntimeException $error) {
        if ($error->getMessage() !== "Unsafe test setting: $key") throw $error;
    } finally {
        config([$key => $old]);
    }
}
echo "Rejected all six unsafe configurations before writes.\n";
