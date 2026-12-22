<?php

// Add customer cases only to an untouched, disposable browser seed.
assertTestStack();
if (getenv('P12_ADMIN') || getenv('P12_USER') !== '1' || DB::table('v2_user')->count() !== 8 ||
    !DB::table('v2_user')->where('id', 7)->where('email', 'sample6@example.test')->exists()) {
    throw new RuntimeException('Unexpected customer fixture');
}

DB::transaction(function () {
    $time = ['created_at' => time(), 'updated_at' => time()];
    DB::table('v2_plan')->where('id', 3)->update(['month_price' => 12345665]);
    DB::table('v2_user')->whereIn('id', [7, 8])->update(['balance' => 4500, 'discount' => 10]);
    DB::table('v2_order')->insert($time + [
        'user_id' => 3, 'plan_id' => 2, 'type' => 2, 'period' => 'month_price',
        'trade_no' => 'P12-QR-001', 'total_amount' => 1234, 'status' => 0,
    ]);
    DB::table('v2_coupon')->insert($time + [
        'name' => 'P12 offer', 'code' => 'P12SAVE', 'type' => 2, 'value' => 10, 'show' => 1,
        'limit_use' => 1, 'started_at' => time() - 60, 'ended_at' => time() + 3600,
    ]);
    DB::table('v2_knowledge')->insert($time + [
        'title' => 'P12 help', 'language' => 'en-US', 'category' => 'Help', 'body' => 'P12 article text', 'show' => 1,
    ]);
    DB::table('v2_stat_user')->insert($time + [
        'user_id' => 7, 'record_at' => strtotime('today'), 'record_type' => 'd',
        'u' => 1048576, 'd' => 2097152, 'server_rate' => 1,
    ]);
});
Cache::put(App\Utils\CacheKey::get('EMAIL_VERIFY_CODE', 'sample5@example.test'), '123456', 900);
