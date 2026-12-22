<?php

// Only invoked on a new disposable web stack, never by the installation or upgrade drills.
assertTestStack();
$fixture = getenv('P12_ADMIN');
if (!in_array($fixture, ['empty', 'full'], true) || DB::table('v2_user')->exists()) {
    throw new RuntimeException('Invalid admin fixture or non-empty database');
}

if ($fixture === 'full') require __DIR__ . '/seed.php';

DB::transaction(function () use ($fixture) {
    $time = ['created_at' => 1700000000, 'updated_at' => 1700000000];
    $i = $fixture === 'full' ? 8 : 0;
    DB::table('v2_user')->insert($time + [
        'email' => "sample$i@example.test", 'password' => password_hash(getenv('E2E_PASSWORD'), PASSWORD_BCRYPT),
        'uuid' => sprintf('00000000-0000-4000-8000-%012d', $i), 'token' => sprintf('%032d', $i), 'is_admin' => 1,
    ]);
    if ($fixture === 'empty') {
        // Keep the open inbox empty and provide a real, message-free conversation by ID.
        DB::table('v2_ticket')->insert($time + [
            'id' => 1, 'user_id' => 1, 'subject' => 'Empty thread', 'level' => 1, 'status' => 1,
        ]);
        return;
    }
    foreach (['coupon', 'giftcard'] as $kind) {
        DB::table('v2_' . $kind)->insert($time + [
            'name' => 'P12 ' . $kind, 'code' => 'P12-' . $kind, 'type' => 1, 'value' => 899,
            'limit_use' => 3, 'started_at' => 1793514600, 'ended_at' => 1797627615,
        ]);
    }
    DB::table('v2_knowledge')->insert($time + [
        'title' => 'P12 article', 'language' => 'en-US', 'category' => 'Demo', 'body' => 'Sample article',
    ]);
    DB::table('v2_notice')->insert($time + ['title' => 'P12 notice', 'content' => 'Sample notice']);
    DB::table('v2_payment')->insert($time + [
        'uuid' => str_repeat('1', 32), 'name' => 'P12 offline', 'payment' => 'BTCPay', 'config' => '{}',
        'handling_fee_fixed' => 125, 'handling_fee_percent' => 2.5,
    ]);
    DB::table('v2_server_route')->insert($time + [
        'remarks' => 'P12 route', 'match' => '["example.invalid"]', 'action' => 'block',
    ]);
    DB::table('v2_server_vmess')->insert($time + [
        'name' => 'P12 node', 'group_id' => '[1]', 'route_id' => '[]', 'host' => 'node.example.invalid',
        'port' => '12345', 'server_port' => 12345, 'rate' => 1, 'network' => 'tcp',
    ]);
});
