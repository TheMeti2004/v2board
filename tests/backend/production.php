<?php
// This checks resolved settings with a synthetic deployment. Never print their values.
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

// Laravel 8 appended its separator even when the supplied prefix ended in one.
if (config('session.cookie') !== 'fixture_session' || config('database.redis.options.prefix') !== 'fixture_'
    || config('cache.prefix') !== 'panel:' || $app['cache']->store('redis')->getStore()->getPrefix() !== 'panel::') {
    throw new RuntimeException('Custom Redis, cache or session names changed');
}

function invalidSettings(): array
{
    $required = [
        'app.env' => 'production', 'app.debug' => false,
        'session.secure' => true, 'session.http_only' => true, 'session.same_site' => 'lax',
        'session.serialization' => 'json', 'cache.serializable_classes' => false,
        'cache.default' => 'redis', 'queue.default' => 'redis',
        'horizon.middleware' => ['admin'], 'auth.guards.api' => null,
        'cors.supports_credentials' => false, 'cors.allowed_origins_patterns' => [],
    ];
    $invalid = [];
    foreach ($required as $key => $value) {
        if (config($key) !== $value) $invalid[] = $key;
    }
    foreach (['admin', 'user'] as $panel) {
        if (!in_array(config("frontend.$panel"), ['legacy', 'new'], true)) $invalid[] = "frontend.$panel";
    }
    $key = config('app.key');
    if (strpos($key, 'base64:') === 0) $key = base64_decode(substr($key, 7), true);
    if (strlen((string) $key) !== 32) $invalid[] = 'app.key';
    foreach (['app.url', 'v2board.app_url'] as $setting) {
        if (!filter_var(config($setting), FILTER_VALIDATE_URL) ||
            parse_url(config($setting), PHP_URL_SCHEME) !== 'https') $invalid[] = $setting;
    }
    foreach (config('cors.allowed_origins') as $origin) {
        if (!preg_match('#^https://[a-z0-9.-]+(:[0-9]+)?$#iD', $origin)) $invalid[] = 'cors.allowed_origins';
    }
    foreach (['production', 'staging'] as $env) {
        $supervisor = config("horizon.environments.$env.V2board");
        if (!$supervisor || $supervisor['connection'] !== 'redis'
            || $supervisor['timeout'] >= config('queue.connections.redis.retry_after')
            || $supervisor['maxProcesses'] < count($supervisor['queue'])) $invalid[] = "horizon.$env";
    }
    return $invalid;
}

$invalid = invalidSettings();
if ($invalid) throw new RuntimeException('Invalid deployment settings: ' . implode(', ', $invalid));
foreach (['app.debug' => true, 'app.key' => '', 'app.url' => 'http://example.test', 'session.secure' => false,
          'cors.allowed_origins' => ['*'], 'frontend.admin' => 'preview', 'queue.default' => 'sync',
          'session.serialization' => 'php', 'cache.serializable_classes' => true] as $name => $bad) {
    $old = config($name);
    config([$name => $bad]);
    if (!in_array($name, invalidSettings(), true)) throw new RuntimeException("Missed setting: $name");
    config([$name => $old]);
}
echo "Production configuration fixture passed and nine invalid settings were rejected.\n";
