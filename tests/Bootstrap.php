<?php

use Illuminate\Filesystem\Filesystem;

require_once __DIR__ . '/../vendor/autoload.php';

// Both PHPUnit generations load this script once. Never reuse another run's cache.
$root = dirname(__DIR__);
$cache = sys_get_temp_dir() . '/v2board-phpunit-' . bin2hex(random_bytes(12));
if (!mkdir($cache, 0700)) {
    throw new RuntimeException('Cannot create PHPUnit cache directory');
}
register_shutdown_function(static function () use ($cache) {
    (new Filesystem())->deleteDirectory($cache);
});

$environment = [
    'APP_ENV' => 'testing',
    'APP_KEY' => 'base64:' . base64_encode(random_bytes(32)),
    'APP_BASE_PATH' => $root,
    'BCRYPT_ROUNDS' => '4',
    'CACHE_DRIVER' => 'array',
    'DB_CONNECTION' => 'sqlite',
    'DB_DATABASE' => ':memory:',
    'DATABASE_URL' => '',
    'MAIL_MAILER' => 'array',
    'MAIL_DRIVER' => 'array',
    'QUEUE_CONNECTION' => 'sync',
    'SESSION_DRIVER' => 'array',
    'VIEW_COMPILED_PATH' => $cache,
];
foreach (['config', 'services', 'packages', 'routes', 'events'] as $name) {
    $environment['APP_' . strtoupper($name) . '_CACHE'] = "$cache/$name.php";
}
foreach ($environment as $name => $value) {
    $_ENV[$name] = $_SERVER[$name] = $value;
    if (!putenv("$name=$value")) {
        throw new RuntimeException("Cannot set PHPUnit environment variable $name");
    }
}

// Boot Artisan outside the runner so its error handlers cannot replace PHPUnit's.
foreach (['config', 'event'] as $name) {
    $process = proc_open([PHP_BINARY, 'artisan', "{$name}:cache", '--quiet'], [], $pipes, $root);
    if (!$process || proc_close($process) !== 0) {
        throw new RuntimeException("Cannot build PHPUnit $name cache");
    }
}
