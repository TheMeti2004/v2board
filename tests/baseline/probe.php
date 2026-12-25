<?php
// CLI only, mounted read-only inside the disposable E2E web container.
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Redis;
use Illuminate\Support\Facades\Schema;
use Tests\Support\CalendarQueueProbe;

if (PHP_SAPI !== 'cli' || getcwd() !== '/var/www/html' || file_exists('.env')
    || getenv('APP_ENV') !== 'testing' || getenv('DB_HOST') !== 'test-mysql'
    || getenv('REDIS_HOST') !== 'test-redis' || getenv('DB_DATABASE') !== 'v2board_e2e'
    || !in_array($argv[1] ?? '', ['prepare', 'check'], true)) {
    throw new RuntimeException('Expected an isolated baseline test');
}
require 'tests/e2e/guard.php';
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
assertTestStack();
$users = DB::table('v2_user');
if ($users->count() !== 8 || $users->where('email', 'like', 'sample%@example.test')->count() !== 8) {
    throw new RuntimeException('Expected the synthetic seed');
}
if ($argv[1] === 'prepare') {
    DB::transaction(function () {
        $stamp = ['created_at' => time(), 'updated_at' => time()];
        DB::table('v2_payment')->insert($stamp + [
            'uuid' => str_repeat('0', 32), 'payment' => 'FixtureOnly', 'name' => 'Offline Demo',
            'config' => '{}', 'enable' => 1,
        ]);
        DB::table('v2_order')->insert($stamp + [
            'user_id' => 3, 'plan_id' => 2, 'type' => 1, 'period' => 'month_price',
            'trade_no' => 'BASELINE-PENDING', 'total_amount' => 1000, 'status' => 0,
        ]);
    });
}
$key = 'p12_' . bin2hex(random_bytes(12));
Queue::connection('redis')->push(new CalendarQueueProbe($key), '', 'ui_e2e');
for ($n = 0; $n < 150 && Redis::get($key) === null; $n++) usleep(100000);
$worker = Redis::get($key);
Redis::del($key);
$tables = DB::select('SHOW TABLES');
$accounts = DB::table('v2_user')->orderBy('id')->get(['id','balance','banned','expired_at','u','d']);
$orders = DB::table('v2_order')->orderBy('id')->get(['id','status','balance_amount','total_amount']);
$prefs = Schema::hasTable('v2_user_preference')
    ? DB::table('v2_user_preference')->orderBy('user_id')->orderBy('panel')->get() : [];
echo json_encode([
    'tables' => count($tables),
    'calendar' => config('app.timezone'),
    'worker' => $worker,
    'jobs' => Queue::size('ui_e2e'),
    'accounts' => count($accounts),
    'banned' => $accounts->sum('banned'),
    'orders' => count($orders),
    'preferences' => count($prefs),
    'ledger' => hash('sha256', json_encode([$accounts, $orders, $prefs], JSON_THROW_ON_ERROR)),
], JSON_THROW_ON_ERROR);
