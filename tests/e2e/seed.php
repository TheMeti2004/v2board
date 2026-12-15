<?php

// No destructive reset. A second run needs a fresh test database.
assertTestStack();
foreach (['v2_user', 'v2_server_group', 'v2_plan', 'v2_order'] as $table) {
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
        DB::table('v2_user')->insert($time + [
            'email' => "sample$i@example.test", 'password' => $password, 'is_admin' => (int) ($i === 0),
            'uuid' => sprintf('00000000-0000-4000-8000-%012d', $i), 'token' => sprintf('%032d', $i),
            'plan_id' => $plan, 'group_id' => 1, 'transfer_enable' => 123, 'speed_limit' => 20,
            'device_limit' => 5, 'expired_at' => null,
        ]);
    }
    // A completed, synthetic order exercises the separate deletion guard for plan 2.
    DB::table('v2_order')->insert($time + [
        'user_id' => 3, 'plan_id' => 2, 'type' => 1, 'period' => 'month_price',
        'trade_no' => 'E2E-COMPLETE-001', 'total_amount' => 1000, 'status' => 3,
    ]);
});
