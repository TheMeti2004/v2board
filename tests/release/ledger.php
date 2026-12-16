<?php
// Called only in the isolated rehearsal, with the active version's no-dev dependencies.
use App\Models\Order;
use App\Services\OrderService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Laravel\Horizon\Contracts\MasterSupervisorRepository;
use Symfony\Component\Process\Process;

function ensureTrial($condition, string $label): void
{
    if (!$condition) throw new RuntimeException("Rehearsal failed: $label");
}

try {
    ensureTrial(getenv('APP_ENV') === 'testing' && getenv('E2E_RUN') && getcwd() === '/site', 'test only');
    chdir('/site/current');
    require 'vendor/autoload.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    require 'tests/e2e/guard.php';
    assertTestStack();
    ensureTrial($app->configurationIsCached() && config('view.compiled') === getcwd() . '/bootstrap/cache/views',
        'release cache');
    ensureTrial(DB::getSchemaBuilder()->hasColumn('v2_server_v2node', 'trusted_x_forwarded_for'), 'SQL revision');
    $number = (int) $argv[2];
    $masters = app(MasterSupervisorRepository::class);
    ensureTrial(!$masters->all(), 'another Horizon master');
    $trade = 'trial-deposit-' . $number;
    $pending = 'trial-open';
    if ($argv[1] === 'enqueue') {
        ensureTrial(!Queue::size('order_handle'), 'empty order queue before payment');
        $deposit = ['plan_id' => 0, 'period' => 'deposit', 'user_id' => 8, 'type' => 9, 'status' => 0];
        if ($number === 1) Order::create($deposit + ['trade_no' => $pending, 'total_amount' => 700]);
        $order = Order::create($deposit + ['trade_no' => $trade, 'total_amount' => 500]);
        ensureTrial((new OrderService($order))->paid("receipt-$number"), 'first payment');
        ensureTrial(!(new OrderService($order->fresh()))->paid('duplicate'), 'duplicate payment');
        ensureTrial(Queue::size('order_handle') === 1, 'one queued order');
        exit(0);
    }
    ensureTrial($argv[1] === 'drain' && Queue::size('order_handle') === 1, 'expected pending job');
    $env = str_starts_with($app->version(), '13.') ? 'staging' : 'local';
    $process = new Process([PHP_BINARY, 'artisan', 'horizon', '--environment=' . $env]);
    $start = microtime(true);
    $process->start();
    try {
        do {
            usleep(100000);
            ensureTrial($process->isRunning(), 'Horizon stopped');
            ensureTrial(microtime(true) - $start < 30, 'order processing timeout');
        } while (Queue::size('order_handle') || count($masters->all()) !== 1);
        $duration = (int) round((microtime(true) - $start) * 1000);
        $process->signal(SIGTERM);
        ensureTrial($process->setTimeout(75)->wait() === 0, 'Horizon shutdown');
    } finally {
        if ($process->isRunning()) $process->stop(10);
    }
    ensureTrial(!$masters->all() && !DB::table('failed_jobs')->exists(), 'no worker or job failure');
    foreach (config("horizon.environments.$env.V2board.queue") as $queue) {
        ensureTrial(!Queue::size($queue), "queue $queue");
    }
    $paid = Order::where('status', 3);
    $total = (int) $paid->sum('total_amount');
    $balance = (int) DB::table('v2_user')->sum('balance');
    $open = Order::where('status', 0)->sole();
    ensureTrial($open->trade_no === $pending && $open->total_amount === 700, 'pending order preserved');
    ensureTrial($paid->count() === $number + 1 && $total === 1000 + $number * 500
        && $balance === $number * 500 && (int) DB::table('v2_user')->where('id', 8)->value('balance') === $balance,
        'paid orders and wallet total');
    for ($i = 1; $i <= $number; $i++) {
        ensureTrial((clone $paid)->where('trade_no', "trial-deposit-$i")->sole()->callback_no === "receipt-$i",
            "receipt $i");
    }
    echo json_encode(['framework' => $app->version(), 'horizonDrainMs' => $duration, 'paid' => $total,
        'wallet' => $balance, 'pending' => $open->total_amount, 'cancelled' => Order::where('status', 2)->count()]);
} catch (Throwable $e) {
    fwrite(STDERR, get_class($e) . ' at ' . basename($e->getFile()) . ':' . $e->getLine() . PHP_EOL);
    if (get_class($e) === RuntimeException::class) fwrite(STDERR, $e->getMessage() . PHP_EOL);
    exit(1);
}
