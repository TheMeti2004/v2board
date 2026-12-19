<?php
// Called only in the isolated rehearsal, with the active version's no-dev dependencies.
use App\Jobs\SendEmailJob;
use App\Models\Order;
use App\Services\OrderService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Redis;
use Laravel\Horizon\Contracts\JobRepository;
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
    require getenv('TRIAL_P11') === '1' ? '/tool/guard.php' : 'tests/e2e/guard.php';
    assertTestStack();
    ensureTrial($app->configurationIsCached() && config('view.compiled') === getcwd() . '/bootstrap/cache/views',
        'release cache');
    ensureTrial(DB::getSchemaBuilder()->hasColumn('v2_server_v2node', 'trusted_x_forwarded_for'), 'SQL revision');
    $number = (int) $argv[2];
    $mail = ($argv[3] ?? '') === 'mail';
    $recipient = "trial-$number@example.test";
    $masters = app(MasterSupervisorRepository::class);
    ensureTrial(!$masters->all(), 'another Horizon master');
    $trade = 'trial-deposit-' . $number;
    $pending = 'trial-open';
    if ($argv[1] === 'restored') {
        ensureTrial(!$masters->all() && !DB::table('failed_jobs')->exists() && !Queue::size('order_handle')
            && !Queue::size('send_email'), 'drained queues after stop');
        ensureTrial((int) DB::table('v2_user')->sum('balance') === 500 * $number
            && (int) DB::table('v2_user')->where('id', 8)->value('balance') === 500 * $number
            && (int) Order::where('status', 3)->sum('total_amount') === 1000 + 500 * $number
            && Order::where('status', 0)->sole()->trade_no === $pending
            && Order::where('trade_no', $pending)->sole()->total_amount === 700
            && DB::table('v2_mail_log')->count() === $number, 'preserved ledger after stop');
        for ($i = 1; $i <= $number; $i++) {
            ensureTrial(Order::where('trade_no', "trial-deposit-$i")->where('status', 3)->sole()->callback_no === "receipt-$i",
                "preserved receipt $i");
        }
        echo 'restored';
        exit(0);
    }
    if ($argv[1] === 'enqueue') {
        ensureTrial(!Queue::size('order_handle'), 'empty order queue before payment');
        $deposit = ['plan_id' => 0, 'period' => 'deposit', 'user_id' => 8, 'type' => 9, 'status' => 0];
        if ($number === 1) Order::create($deposit + ['trade_no' => $pending, 'total_amount' => 700]);
        $order = Order::create($deposit + ['trade_no' => $trade, 'total_amount' => 500]);
        ensureTrial((new OrderService($order))->paid("receipt-$number"), 'first payment');
        ensureTrial(!(new OrderService($order->fresh()))->paid('duplicate'), 'duplicate payment');
        ensureTrial(Queue::size('order_handle') === 1, 'one queued order');
        if ($mail) {
            ensureTrial(config('mail.default', config('mail.driver')) === 'array'
                && !config('v2board.email_host') && !Queue::size('send_email'), 'test mail transport');
            SendEmailJob::dispatch([
                'email' => $recipient, 'subject' => "Trial $number", 'template_name' => 'notify',
                'template_value' => ['name' => 'Trial', 'url' => 'https://panel.example.test', 'content' => 'Test'],
            ]);
        }
        exit(0);
    }
    ensureTrial($argv[1] === 'drain' && Queue::size('order_handle') === 1, 'expected pending job');
    $metrics = [];
    if ($mail) {
        ensureTrial(Queue::size('send_email') === 1, 'one queued email');
        foreach (['send_email', 'order_handle'] as $name) {
            $job = json_decode(Redis::lindex("queues:$name", 0), true, 512, JSON_THROW_ON_ERROR);
            $pendingJobs[$name] = [$job['id'], (float) $job['pushedAt']];
        }
    }
    $env = str_starts_with($app->version(), '13.') ? 'staging' : 'local';
    $process = new Process([PHP_BINARY, 'artisan', 'horizon', '--environment=' . $env]);
    $start = microtime(true);
    $process->start();
    try {
        do {
            usleep(100000);
            ensureTrial($process->isRunning(), 'Horizon stopped');
            ensureTrial(microtime(true) - $start < 30, 'order processing timeout');
        } while (Queue::size('order_handle') || ($mail && Queue::size('send_email')) || count($masters->all()) !== 1);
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
    if ($mail) {
        foreach ($pendingJobs as $name => [$id, $pushed]) {
            $record = app(JobRepository::class)->getJobs([$id])->sole();
            ensureTrial($record->status === 'completed' && $pushed > 0 && $record->reserved_at >= $pushed,
                "Horizon timing for $name");
            $metrics['waitMs'][$name] = (int) round(($record->reserved_at - $pushed) * 1000);
        }
        ensureTrial(DB::table('v2_mail_log')->where('email', $recipient)->whereNull('error')->count() === 1
            && DB::table('v2_mail_log')->count() === $number, 'one test email without delivery errors');
        $metrics['emails'] = $number;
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
    echo json_encode($metrics + ['framework' => $app->version(), 'horizonDrainMs' => $duration, 'paid' => $total,
        'wallet' => $balance, 'pending' => $open->total_amount, 'cancelled' => Order::where('status', 2)->count()]);
} catch (Throwable $e) {
    fwrite(STDERR, get_class($e) . ' at ' . basename($e->getFile()) . ':' . $e->getLine() . PHP_EOL);
    if (get_class($e) === RuntimeException::class) fwrite(STDERR, $e->getMessage() . PHP_EOL);
    exit(1);
}
