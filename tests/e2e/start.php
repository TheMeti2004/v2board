<?php
// This script runs only in an empty test container. It does not import the local .env or cache.
require __DIR__ . '/guard.php';
$verification = $argv[1] === 'backend' && isVerificationStack();
if (!in_array($argv[1], ['backend', 'web', 'worker'], true) || getenv('APP_ENV') !== 'testing' || (!$verification && !is_dir('/settings')) || getcwd() !== '/var/www/html'
    || file_exists('.env') || file_exists('config/v2board.php')) {
    throw new RuntimeException('Run using compose.testing.yaml');
}
if (!$verification) {
    passthru('php docker/check-runtime.php development', $status);
    if ($status !== 0) exit($status);
}
foreach (['bootstrap/cache', 'config/theme', 'storage/logs', 'storage/framework/views',
          'storage/framework/cache', 'storage/framework/sessions'] as $dir) {
    if (!is_dir($dir)) mkdir($dir, 0775, true);
}
foreach (glob('/settings/*.php') as $file) {
    if (basename($file) === 'v2board.php') continue;
    // On Windows bind mounts PHP copy() can leave a zero-filled tail.
    $target = 'config/' . basename($file);
    $source = file_get_contents($file);
    if ($source === false || file_put_contents($target, $source) !== strlen($source)
        || file_get_contents($target) !== $source) {
        throw new RuntimeException('Failed to copy test setting ' . basename($file));
    }
}
$settings = ['secure_path' => 'test-admin', 'app_url' => 'http://127.0.0.1:18080'];
if ($argv[1] === 'web' && getenv('P12_ADMIN') === 'full') {
    $settings += ['app_name' => 'P12 Site', 'currency' => 'EUR', 'currency_symbol' => '€'];
}
if ($argv[1] === 'backend') {
    // The worker is a separate PHP process. It must load the same bonus schedule.
    $settings['deposit_bounus'] = ['5:0.29'];
    $settings['telegram_bot_enable'] = 0;
}
file_put_contents('config/v2board.php', '<?php return ' . var_export($settings, true) . ';');
$theme = json_decode(file_get_contents('public/theme/default/config.json'), true, 512, JSON_THROW_ON_ERROR);
$values = [];
foreach ($theme['configs'] as $field) $values[$field['field_name']] = $field['default_value'] ?? '';
file_put_contents('config/theme/default.php', '<?php return ' . var_export($values, true) . ';');

if ($argv[1] === 'backend') {
    foreach ([
        'php tests/backend/check.php negative',
        'php vendor/bin/phpunit --do-not-cache-result --colors=never --display-all-issues',
        'php tests/backend/check.php runtime uncached',
        'php artisan config:cache',
        'php tests/backend/check.php runtime cached',
        'php tests/backend/check.php integration',
        'php artisan config:clear',
        'php tests/backend/check.php compatibility',
    ] as $command) {
        passthru($command, $status);
        if ($status !== 0) exit($status);
    }
    $settings['app_url'] = 'https://panel.example.test';
    file_put_contents('config/v2board.php', '<?php return ' . var_export($settings, true) . ';');
    passthru('APP_ENV=production APP_URL=https://panel.example.test CORS_ALLOWED_ORIGINS= ADMIN_UI=legacy USER_UI=legacy '
        . 'CACHE_PREFIX=panel: REDIS_PREFIX=fixture_ SESSION_COOKIE=fixture_session php tests/backend/check.php production', $status);
    exit($status);
}

require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
assertTestStack();
if ($argv[1] === 'worker') {
    pcntl_exec(PHP_BINARY, ['artisan', 'queue:work', 'redis', '--queue=ui_e2e']);
} else {
    require __DIR__ . (getenv('P12_ADMIN') ? '/admin.php' : '/seed.php');
    if (getenv('P12_USER') === '1') require __DIR__ . '/customer.php';
    pcntl_exec(PHP_BINARY, ['-S', '0.0.0.0:8000', '-t', 'public', 'tests/e2e/router.php']);
}
throw new RuntimeException('Could not launch test process');
