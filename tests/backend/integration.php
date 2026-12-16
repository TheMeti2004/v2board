<?php

use App\Models\Order;
use App\Models\User;
use App\Services\AuthService;
use App\Services\OrderService;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Symfony\Component\Process\Process;
use Tests\Integration\QueueProbe;

if (getenv('APP_ENV') !== 'testing' || !getenv('E2E_RUN') || !is_dir('/settings')) exit(1);
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
require __DIR__ . '/../e2e/guard.php';
assertTestStack();

function check(bool $condition, string $label): void
{
    if (!$condition) throw new RuntimeException("Failed: $label");
}

function api(string $path, string $token = '', ?array $payload = null, int $status = 200)
{
    $request = Request::create($path, $payload === null ? 'GET' : 'POST', $payload ?? []);
    $request->headers->set('Accept', 'application/json');
    if ($token) $request->headers->set('Authorization', $token);
    $response = app(Kernel::class)->handle($request);
    check($response->getStatusCode() === $status, "$path expected $status, got " . $response->getStatusCode());
    return $response->getContent();
}

// Both processes read the pending state before either writes. The parent holds
// the row until its transition is complete, making both outcomes reproducible.
if (isset($argv[1])) {
    $order = Order::where('trade_no', $argv[2])->firstOrFail();
    check($order->status === 0, 'contender must see pending order');
    echo DB::selectOne('SELECT CONNECTION_ID() AS id')->id . "\n";
    fflush(STDOUT);
    $service = new OrderService($order);
    $accepted = $argv[1] === 'pay' ? $service->paid('second') : $service->cancel();
    check(!$accepted, 'stale transition must not win');
    exit(0);
}

function race(Order $order, string $winner, string $contender): void
{
    $second = new Process([PHP_BINARY, __DIR__ . '/check.php', 'integration', $contender, $order->trade_no]);
    $second->setTimeout(20);
    try {
        DB::transaction(function () use ($order, $winner, $second) {
            $locked = Order::lockForUpdate()->findOrFail($order->id);
            $connection = DB::selectOne('SELECT CONNECTION_ID() AS id')->id;
            $second->start();
            $ready = $second->waitUntil(function ($type, $line) use ($connection) {
                return $type === Process::OUT && (int) $line > 0 && (int) $line !== (int) $connection;
            });
            check($ready, 'independent MySQL connection');
            $service = new OrderService($locked);
            check($winner === 'pay' ? $service->paid('first') : $service->cancel(), 'first transition');
        });
        check($second->wait() === 0, 'race result');
    } finally {
        if ($second->isRunning()) $second->stop();
    }
}

function drain(array $queues): void
{
    $worker = new Process([PHP_BINARY, 'artisan', 'queue:work', 'redis', '--queue=' . implode(',', $queues),
        '--tries=2', '--stop-when-empty', '--sleep=1', '--timeout=15']);
    $worker->setTimeout(30)->mustRun();
    foreach ($queues as $name) check(Queue::size($name) === 0, "drained $name");
}

require __DIR__ . '/../e2e/seed.php';
$health = json_decode(api('/api/v1/health'), true)['data'];
check($health['checks'] === ['mysql' => true, 'redis' => true], 'health');
$login = function ($id) {
    return (new AuthService(User::findOrFail($id)))->generateAuthData(request())['auth_data'];
};
$admin = $login(1);
$buyer = $login(2);
api('/monitor/api/masters', '', null, 403);
api('/monitor/api/masters', $buyer, null, 403);
api('/monitor/api/masters', $admin);
echo "MySQL + Redis health and Horizon authorization passed.\n";

$time = ['created_at' => time(), 'updated_at' => time()];
DB::table('v2_coupon')->insert($time + ['name' => 'Offer', 'code' => 'OFFER', 'type' => 2,
    'value' => 20, 'show' => 1, 'started_at' => time() - 60, 'ended_at' => time() + 3600]);
User::whereKey(2)->update(['balance' => 150, 'discount' => 10]);
$save = function ($body) use ($buyer) {
    $trade = json_decode(api('/api/v1/user/order/save', $buyer, $body), true)['data'];
    return Order::where('trade_no', $trade)->firstOrFail();
};
$balance = function () { return User::findOrFail(2)->balance; };
$cancelled = $save(['period' => 'month_price', 'plan_id' => 1, 'coupon_code' => 'OFFER']);
check([$cancelled->discount_amount, $cancelled->balance_amount, $cancelled->total_amount, $balance()]
    === [150, 150, 200, 0], 'discount + balance');
race($cancelled, 'cancel', 'pay');
check($cancelled->refresh()->status === 2 && $balance() === 150 && $cancelled->callback_no === null,
    'single refund');
check(!(new OrderService($cancelled))->cancel() && $balance() === 150, 'refund retry');

class SyntheticReceipt
{
    public static $trade;

    public function notify($payload)
    {
        return ['trade_no' => self::$trade, 'callback_no' => 'fixture-receipt'];
    }
}
class_alias(SyntheticReceipt::class, 'App\Payments\SyntheticReceipt');
DB::table('v2_payment')->insert($time + ['uuid' => 'fixture', 'payment' => 'SyntheticReceipt',
    'name' => 'Fixture', 'enable' => 1, 'config' => '{}']);
SyntheticReceipt::$trade = $cancelled->trade_no;
$notify = '/api/v1/guest/payment/notify/SyntheticReceipt/fixture';
check(api($notify, '', ['signature' => 'private-test-data']) === 'success', 'late receipt acknowledged');
$log = DB::table('v2_log')->where('title', 'Payment received for cancelled order')->first();
check($log && json_decode($log->context, true) === [
    'trade_no' => $cancelled->trade_no, 'receipt_hash' => hash('sha256', 'fixture-receipt'),
], 'reconciliation record');
check($log->data === '{}' && strpos($log->uri, 'fixture') === false, 'private payment fields omitted');
check(Queue::size('order_handle') === 0 && $balance() === 150, 'no late fulfilment');

foreach (['cancel', 'pay'] as $contender) {
    $before = $balance();
    $deposit = $save(['period' => 'deposit', 'plan_id' => 0, 'deposit_amount' => 500]);
    race($deposit, 'pay', $contender);
    SyntheticReceipt::$trade = $deposit->trade_no;
    check(api($notify, '', []) === 'success', 'duplicate receipt acknowledged');
    check($deposit->refresh()->callback_no === 'first' && Queue::size('order_handle') === 1, 'single dispatch');
    drain(['order_handle']);
    (new OrderService($deposit))->open();
    check($deposit->refresh()->status === 3 && $balance() === $before + 529, 'exactly one credit with bonus');
}
echo "Three two-connection races, discount, refund, late receipt and bonus passed.\n";

$queues = ['order_handle', 'traffic_fetch', 'stat', 'send_email', 'send_email_mass', 'send_telegram'];
foreach (['staging', 'production'] as $env) {
    check(config("horizon.environments.$env.V2board.queue") === $queues, "$env queues");
}
foreach ($queues as $queue) {
    check(config('horizon.waits.redis:' . $queue) > 0, 'wait monitoring');
    Queue::push(new QueueProbe($queue), '', $queue);
}
Queue::push(new QueueProbe('stat', 1), '', 'stat');
Queue::push(new QueueProbe('stat', 2), '', 'stat');
drain($queues);
foreach ($queues as $queue) {
    $wait = Cache::get("probe:$queue:0:wait");
    check(is_numeric($wait) && $wait >= 0 && (int) Cache::get("probe:$queue:0:attempts") === 1, "completed $queue");
    echo "$queue wait " . round($wait * 1000) . " ms\n";
}
check((int) Cache::get('probe:stat:1:attempts') === 2 && Cache::has('probe:stat:1:wait'), 'retry recovered');
check((int) Cache::get('probe:stat:2:attempts') === 2 && !Cache::has('probe:stat:2:wait')
    && DB::table('failed_jobs')->where('queue', 'stat')->count() === 1, 'exhausted retry recorded');
$schedule = app(Schedule::class);
check(count($schedule->events()) >= 10, 'scheduler registered');
foreach ($schedule->events() as $event) {
    check($event->onOneServer && $event->withoutOverlapping, 'single scheduler and no overlap');
}
$event = $schedule->events()[0];
$slot = now();
check($schedule->serverShouldRun($event, $slot), 'first scheduler acquires slot');
check(!(new Schedule())->serverShouldRun($event, $slot), 'other scheduler denied for same minute');
echo "Six Redis queues, retry, failure recording, clean worker exit and scheduler locks passed.\n";
