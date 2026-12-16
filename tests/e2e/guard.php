<?php

function assertTestStack(): void
{
    $expected = [
        'app.env' => 'testing',
        'app.url' => 'http://127.0.0.1:18080',
        'database.default' => 'mysql',
        'database.connections.mysql.host' => 'test-mysql',
        'database.connections.mysql.database' => 'v2board_e2e',
        'database.connections.mysql.username' => 'e2e_only',
        'database.redis.default.host' => 'test-redis',
        'database.redis.cache.host' => 'test-redis',
        'database.redis.options.prefix' => 'v2board_e2e_',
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
    if ($db->db !== 'v2board_e2e' || explode('@', $db->account)[0] !== 'e2e_only') {
        throw new RuntimeException('Unexpected database connection');
    }
}
