<?php
// Only run by the isolated installer. Never echo configuration values or database exceptions.
use Illuminate\Console\Scheduling\Schedule;
use Tests\Support\CalendarQueueProbe;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Redis;

function calendarCheck(bool $valid, string $test): void
{
    if (!$valid) {
        fwrite(STDERR, "Calendar check failed: $test\n");
        exit(1);
    }
}

calendarCheck(PHP_SAPI === 'cli' && in_array(getcwd(), ['/var/www/html', '/tmp/prior'], true)
    && is_file('/fixture/baseline.tar') && preg_match('/^v2-install-[a-f0-9]{20}$/D', getenv('P92_PROJECT'))
    && count($argv) === 4, 'test container');
require 'vendor/autoload.php';

// The rollback fixture uses production dependencies without autoload-dev.
require_once __DIR__ . '/../Support/CalendarQueueProbe.php';

try {
    [, $zone, $cache, $mode] = $argv;
    $app = require 'bootstrap/app.php';
    calendarCheck(realpath($app->basePath()) === getcwd(), 'correct release directory');
    $http = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $request = Request::create('/api/v1/health');
    $response = $http->handle($request);
    calendarCheck($response->getStatusCode() === 200 && config('database.connections.mysql.host') === 'mysql'
        && config('database.redis.default.host') === 'redis', 'isolated HTTP health');
    calendarCheck(config('app.timezone') === $zone && date_default_timezone_get() === $zone
        && $app->configurationIsCached() === ($cache === 'cached'), 'web config and PHP');
    $http->terminate($request, $response);
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    calendarCheck(config('app.timezone') === $zone && date_default_timezone_get() === $zone, 'CLI');
    require __DIR__ . '/../../scripts/release-calendar.php';
    if ($mode === 'reject') {
        try {
            checkReleaseCalendar(file_get_contents('.env'), config()->all(), ['app' => ['timezone' => 'UTC']]);
        } catch (RuntimeException $error) {
            calendarCheck(str_contains($error->getMessage(), 'Operational timezone mismatch'), 'specific rollback refusal');
            echo "Incompatible rollback refused\n";
            exit(0);
        }
        calendarCheck(false, 'incompatible rollback accepted');
    }

    $isUtc = $zone === 'UTC';
    $environment = file_get_contents('.env');
    checkReleaseCalendar($environment, config()->all(), null);
    checkReleaseCalendar($environment, config()->all(), ['app' => ['timezone' => $zone]]);
    try {
        checkReleaseCalendar($environment, config()->all(), ['app' => ['timezone' => $isUtc ? 'Asia/Shanghai' : 'UTC']]);
        calendarCheck(false, 'accepted a change to the active calendar');
    } catch (RuntimeException $error) {
        calendarCheck(str_contains($error->getMessage(), 'Operational timezone mismatch'), 'specific active calendar refusal');
    }
    $date = $isUtc ? '2028-02-29 16:00' : '2028-03-01 00:00';
    $key = 'calendar_' . bin2hex(random_bytes(6));
    Queue::connection('redis')->push(new CalendarQueueProbe($key), '', $key);
    calendarCheck(Artisan::call('queue:work', ['connection' => 'redis', '--queue' => $key, '--once' => true,
        '--sleep' => 0, '--tries' => 1]) === 0 && Redis::get($key) === "$zone|$zone|$date", 'Redis worker');
    Redis::del($key);

    $schedule = $app->make(Schedule::class);
    // The second scheduler sees the same isolated lock store as the first.
    $schedule->useCache('array');
    $second = new Schedule();
    $second->useCache('array');
    $midnight = strtotime($isUtc ? '2028-03-01 00:00 UTC' : '2028-02-29 16:00 UTC');
    foreach (['reset:traffic' => 0, 'reset:log' => 0, 'v2board:statistics' => 600,
        'send:remindMail' => 41400, 'check:renewal' => 81000] as $name => $offset) {
        $event = collect($schedule->events())->sole(fn ($entry) => str_contains($entry->command, $name));
        $slot = Carbon::createFromTimestamp($midnight + $offset, $zone);
        calendarCheck($event->onOneServer && $event->withoutOverlapping
            && $schedule->serverShouldRun($event, $slot) && !$second->serverShouldRun($event, $slot), "duplicate $name");
        foreach ([-60, 0, 60, $isUtc ? -28800 : 28800] as $diff) {
            Carbon::setTestNow(Carbon::createFromTimestamp($midnight + $offset + $diff, $zone));
            calendarCheck($event->isDue($app) === ($diff === 0), "schedule $name");
        }
    }
    Carbon::setTestNow();
    if ($mode === 'probe') {
        echo "Calendar probe OK\n";
        exit(0);
    }
    // This runs the same ledger on the old code, candidate and backported release.
    require __DIR__ . '/calendar-ledger.php';
    echo 'Ledger ' . hash('sha256', json_encode($ledger, JSON_THROW_ON_ERROR)) . "\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'Calendar exception ' . get_class($error) . ' at ' . basename($error->getFile()) . ':' . $error->getLine() . "\n");
    exit(1);
}
