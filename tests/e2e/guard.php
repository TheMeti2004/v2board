<?php

function isVerificationStack(): bool
{
    return getenv('VERIFY_MODE') === 'development' && getenv('DB_HOST') === 'mysql85'
        && getenv('REDIS_HOST') === 'redis85' && !is_dir('/settings') && !file_exists('.env');
}

function isReleaseFixture(): bool
{
    $revision = basename(getcwd());
    $allowed = [getenv('CANDIDATE')];
    if (getenv('TRIAL_P11') === '1') $allowed[] = getenv('PREVIOUS');
    return preg_match('/^[a-f0-9]{40}$/D', $revision) && in_array($revision, $allowed, true)
        && getcwd() === "/site/releases/$revision" && realpath('.env') === '/site/shared/.env'
        && getenv('COMPOSER_DISABLE_NETWORK') === '1' && getenv('DB_HOST') === 'test-mysql'
        && getenv('REDIS_HOST') === 'test-redis' && getenv('APP_ENV') === 'testing';
}

function assertTestStack(): void
{
    if (PHP_MAJOR_VERSION !== 8 || PHP_MINOR_VERSION !== 5 || !str_starts_with(app()->version(), '13.')) {
        throw new RuntimeException('Expected PHP 8.5 and Laravel 13 in the test stack');
    }
    $verification = isVerificationStack();
    $port = '18080';
    if (getenv('TRIAL_P11') === '1' && isReleaseFixture()) {
        $utcUpgrade = getenv('TRIAL_P12') === '1' && getenv('TRIAL_ZONE') === 'UTC';
        $port = (getenv('TRIAL_FRESH') === '1' || $utcUpgrade) ? '18081' : '18082';
    }
    $expected = [
        'app.env' => 'testing',
        'app.url' => 'http://127.0.0.1:' . $port,
        'database.default' => 'mysql',
        'database.connections.mysql.host' => $verification ? 'mysql85' : 'test-mysql',
        'database.connections.mysql.database' => $verification ? 'upgrade_test' : 'v2board_e2e',
        'database.connections.mysql.username' => $verification ? 'upgrade_only' : 'e2e_only',
        'database.redis.default.host' => $verification ? 'redis85' : 'test-redis',
        'database.redis.cache.host' => $verification ? 'redis85' : 'test-redis',
        'database.redis.options.prefix' => $verification ? 'v2board_upgrade_' : 'v2board_e2e_',
        'queue.default' => 'redis',
        'queue.connections.redis.connection' => 'default',
        'queue.connections.redis.queue' => 'ui_e2e',
        'cache.default' => 'redis',
        'mail.default' => 'array',
        'v2board.secure_path' => 'test-admin',
    ];
    foreach ($expected as $key => $value) {
        if (config($key) !== $value) throw new RuntimeException("Unsafe test setting: $key");
    }
    if (!app()->environment('testing') || config('database.connections.mysql.url') ||
        config('database.redis.default.url') || config('database.redis.cache.url') ||
        config('database.connections.mysql.unix_socket') || (file_exists('.env') && !isReleaseFixture())
        || !preg_match('/^[0-9a-f]{20}$/D', (string) getenv('E2E_RUN'))) {
        throw new RuntimeException('Unexpected test environment');
    }
    $db = DB::selectOne('SELECT DATABASE() AS db, CURRENT_USER() AS account');
    if ($db->db !== $expected['database.connections.mysql.database']
        || explode('@', $db->account)[0] !== $expected['database.connections.mysql.username']) {
        throw new RuntimeException('Unexpected database connection');
    }
}
