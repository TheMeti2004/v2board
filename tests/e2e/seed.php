<?php

// No destructive reset. A second run needs a fresh test database.
assertTestStack();
foreach (['v2_user', 'v2_server_group', 'v2_plan', 'v2_order', 'v2_ticket', 'v2_ticket_message', 'v2_stat'] as $table) {
    if ($table === 'v2_user' && defined('TRIAL_INSTALLED_ADMIN') && isReleaseFixture()
        && DB::table($table)->count() === 1 && DB::table($table)->where('id', 1)->where('is_admin', 1)
            ->where('email', 'sample0@example.test')->exists()) continue;
    if (DB::table($table)->exists()) throw new RuntimeException('Expected an empty test database');
}

DB::transaction(function () {
    $time = ['created_at' => 1700000000, 'updated_at' => 1700000000];
    foreach (['Local Demo', 'Second group'] as $i => $name) {
        DB::table('v2_server_group')->insert($time + ['id' => $i + 1, 'name' => $name]);
    }
    foreach (['Demo Basic', 'Demo Premium', 'Demo Ultimate'] as $i => $name) {
        DB::table('v2_plan')->insert($time + [
            'id' => $i + 1, 'sort' => $i + 1, 'group_id' => 1, 'name' => $name, 'show' => 1,
            'month_price' => ($i + 1) * 500, 'transfer_enable' => [30, 100, 200][$i],
            'content' => 'پلن آزمایشی ماهانه با ' . [30, 100, 200][$i] . ' گیگابایت حجم',
            'capacity_limit' => $i === 1 ? 5 : null,
        ]);
    }
    $password = password_hash(getenv('E2E_PASSWORD'), PASSWORD_BCRYPT);
    foreach ([null, 1, 2, 1, 1, 2, 3, 3] as $i => $plan) {
        if ($i === 0 && defined('TRIAL_INSTALLED_ADMIN')) continue;
        DB::table('v2_user')->insert($time + [
            'invite_user_id' => $i === 2 ? 2 : null,
            'email' => "sample$i@example.test", 'password' => $password, 'is_admin' => (int) ($i === 0),
            'uuid' => sprintf('00000000-0000-4000-8000-%012d', $i), 'token' => sprintf('%032d', $i),
            'plan_id' => $plan, 'group_id' => 1, 'transfer_enable' => 123, 'speed_limit' => 20,
            'device_limit' => 5, 'expired_at' => null,
        ]);
    }
    foreach ([0, 1, 3] as $i => $count) {
        DB::table('v2_stat')->insert($time + [
            'record_at' => 1700000000 + $i * 86400, 'record_type' => 'd',
            'order_count' => $count, 'order_total' => $count * 525,
            'paid_count' => $count, 'paid_total' => $count * 525,
            'commission_count' => $i, 'commission_total' => $i * 100,
            'register_count' => $i, 'invite_count' => 0, 'transfer_used_total' => '0',
        ]);
    }
    // A completed, synthetic order exercises the separate deletion guard for plan 2.
    DB::table('v2_order')->insert($time + [
        'user_id' => 3, 'plan_id' => 2, 'type' => 1, 'period' => 'month_price',
        'invite_user_id' => 2, 'commission_balance' => 100, 'commission_status' => 0,
        'trade_no' => 'E2E-COMPLETE-001', 'total_amount' => 1000, 'status' => 3,
    ]);
    DB::table('v2_ticket')->insert($time + [
        'id' => 1, 'user_id' => 3, 'subject' => 'Demo ticket', 'level' => 1,
    ]);
    DB::table('v2_ticket_message')->insert($time + [
        'ticket_id' => 1, 'user_id' => 3, 'message' => "Sample question\nپرسش",
    ]);
});
