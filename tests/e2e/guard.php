<?php

function isUpgradeTestStack(): bool
{
    return getenv('UPGRADE_MODE') === 'development' && getenv('DB_HOST') === 'mysql85'
        && getenv('REDIS_HOST') === 'redis85' && !is_dir('/settings') && !file_exists('.env');
}

function assertTestStack(): void
{
    $upgrade = isUpgradeTestStack();
    $expected = [
        'app.env' => 'testing',
        'app.url' => 'http://127.0.0.1:18080',
        'database.default' => 'mysql',
        'database.connections.mysql.host' => $upgrade ? 'mysql85' : 'test-mysql',
        'database.connections.mysql.database' => $upgrade ? 'upgrade_test' : 'v2board_e2e',
        'database.connections.mysql.username' => $upgrade ? 'upgrade_only' : 'e2e_only',
        'database.redis.default.host' => $upgrade ? 'redis85' : 'test-redis',
        'database.redis.cache.host' => $upgrade ? 'redis85' : 'test-redis',
        'database.redis.options.prefix' => $upgrade ? 'v2board_upgrade_' : 'v2board_e2e_',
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
        config('database.connections.mysql.unix_socket') || !getenv('E2E_RUN')) {
        throw new RuntimeException('Unexpected test environment');
    }
    $db = DB::selectOne('SELECT DATABASE() AS db, CURRENT_USER() AS account');
    if ($db->db !== $expected['database.connections.mysql.database']
        || explode('@', $db->account)[0] !== $expected['database.connections.mysql.username']) {
        throw new RuntimeException('Unexpected database connection');
    }
}
