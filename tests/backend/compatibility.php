<?php

use App\Http\Middleware\TrustProxies;
use App\Jobs\SendEmailJob;
use App\Support\PanelMail;
use App\Support\NotificationContext;
use App\Services\MailService;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Event;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Contracts\Filesystem\FileNotFoundException;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\View\ViewException;

function verifyUpgrade(bool $ok, string $step): void
{
    if (!$ok) throw new RuntimeException("Upgrade check failed: $step");
}

verifyUpgrade(getenv('APP_ENV') === 'testing' && !file_exists('.env') && getcwd() === '/var/www/html',
    'disposable container only');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (getenv('E2E_RUN')) {
    require __DIR__ . '/../e2e/guard.php';
    assertTestStack();
} else {
    verifyUpgrade(getenv('VERIFY_MODE') === 'production' && config('database.connections.mysql.host') === 'mysql85'
        && config('database.redis.default.host') === 'redis85'
        && DB::selectOne('SELECT DATABASE() AS db')->db === 'upgrade_test', 'upgrade database');
}
verifyUpgrade(config('mail.default') === 'array' && config('queue.default') === 'redis', 'test transports');
verifyUpgrade(!config('app.debug') && !$app->isDownForMaintenance(), 'initial application state');
$kernel = $app->make(Kernel::class);
$health = function () use ($kernel) {
    return $kernel->handle(Request::create('https://panel.example.test/api/v1/health'));
};
verifyUpgrade($health()->getStatusCode() === 200, 'healthy before maintenance');
try {
    verifyUpgrade(Artisan::call('down', ['--retry' => 15]) === 0, 'enter maintenance');
    $response = $health();
    verifyUpgrade($response->getStatusCode() === 503 && $response->headers->get('Retry-After') === '15'
        && isset(json_decode($response->getContent(), true)['message']), 'maintenance JSON and retry time');
} finally {
    Artisan::call('up');
}
verifyUpgrade($health()->getStatusCode() === 200, 'healthy after maintenance');
$denied = $kernel->handle(Request::create('https://panel.example.test/api/v1/user/checkLogin'));
verifyUpgrade($denied->getStatusCode() === 403 && isset(json_decode($denied->getContent(), true)['message']),
    'API authorization error');
$app['router']->get('/api/v1/_fixture/failure', function () { abort(500, 'Fixture error'); });
$failed = $kernel->handle(Request::create('https://panel.example.test/api/v1/_fixture/failure'));
verifyUpgrade($failed->getStatusCode() === 500
    && json_decode($failed->getContent(), true) === ['message' => 'Fixture error'], 'HTTP error JSON');
foreach ([new ViewException('fixture-private'), new RuntimeException('fixture-private')] as $error) {
    $response = $app->make(ExceptionHandler::class)->render(Request::create('/api/v1/test'), $error);
    verifyUpgrade($response->getStatusCode() === 500
        && array_keys(json_decode($response->getContent(), true)) === ['message']
        && strpos($response->getContent(), 'fixture-private') === false, 'private JSON errors');
}
verifyUpgrade(config('trustedproxy.proxies') === [], 'proxy trust is opt-in');
foreach ([false, true] as $trusted) {
    config(['trustedproxy.proxies' => $trusted ? ['192.0.2.10'] : []]);
    $request = Request::create('http://panel.example.test/', 'GET', [], [], [], [
        'REMOTE_ADDR' => '192.0.2.10', 'HTTP_X_FORWARDED_PROTO' => 'https', 'HTTP_X_FORWARDED_PORT' => '443',
    ]);
    $url = (new TrustProxies())->handle($request, function ($request) {
        $generator = clone app('url');
        $generator->setRequest($request);
        return $generator->to('callback');
    });
    verifyUpgrade($url === ($trusted ? 'https' : 'http') . '://panel.example.test/callback', 'proxy URL');
}
config(['trustedproxy.proxies' => []]);
$health();
echo "Application boot, maintenance, error JSON and proxy URLs passed.\n";

// The connection-local table shadows any existing v2_log, including in the no-dev install.
DB::statement('CREATE TEMPORARY TABLE v2_log (title TEXT, level VARCHAR(11), host VARCHAR(255),
    uri VARCHAR(255), method VARCHAR(11), ip VARCHAR(128), data TEXT, context TEXT,
    created_at INT NOT NULL, updated_at INT NOT NULL)');
Log::channel('mysql')->error('fixture-private', [
    'exception' => new RuntimeException('fixture-private'), 'token' => 'fixture-private',
]);
$entry = DB::table('v2_log')->sole();
verifyUpgrade($entry->title === 'Application exception' && $entry->level === 'ERROR'
    && json_decode($entry->context, true) === ['exception' => RuntimeException::class]
    && $entry->created_at === $entry->updated_at && $entry->created_at > 0
    && strpos(json_encode($entry), 'fixture-private') === false, 'sanitized MySQL error log');
DB::statement('DROP TEMPORARY TABLE v2_log');
echo "Sanitized error recorded in temporary MySQL log table.\n";

foreach (['local' => 'app', 'public' => 'app/public'] as $name => $root) {
    $disk = Storage::disk($name);
    $file = 'compat-' . bin2hex(random_bytes(6)) . '.txt';
    $path = storage_path("$root/$file");
    verifyUpgrade($disk->path($file) === $path, "$name storage path");
    try {
        verifyUpgrade($disk->put($file, 'آزمایش') && $disk->get($file) === 'آزمایش', "$name round trip");
        verifyUpgrade(file_get_contents($path) === 'آزمایش', "$name physical path");
        if ($name === 'public') {
            verifyUpgrade($disk->url($file) === config('app.url') . "/storage/$file", 'public URL');
        }
        verifyUpgrade($disk->put($file, 'updated') && $disk->get($file) === 'updated', "$name overwrite");
    } finally {
        $disk->delete($file);
    }
    verifyUpgrade(!$disk->exists($file) && !file_exists($path), "$name deleted");
    // Laravel 8 throws on a missing file. Flysystem 3 uses null by default.
    try {
        $missing = $disk->get($file);
        verifyUpgrade(version_compare($app->version(), '9.0', '>=') && $missing === null, "$name missing file");
    } catch (FileNotFoundException $e) {
        verifyUpgrade(version_compare($app->version(), '9.0', '<'), "$name legacy exception");
    }
}
echo "Local and public disk read, write, overwrite and delete passed.\n";

// Two jobs, one real Redis worker. Never hand a message to an SMTP server.
DB::statement('CREATE TEMPORARY TABLE v2_mail_log (id INT AUTO_INCREMENT PRIMARY KEY, email TEXT,
    subject TEXT, template_name TEXT, error TEXT, created_at INT, updated_at INT)');
$original = config('mail');
$profiles = [
    ['host' => 'a.example.test', 'port' => 465, 'encryption' => 'ssl', 'scheme' => 'smtps'],
    ['host' => 'b.example.test', 'port' => 587, 'encryption' => 'tls', 'scheme' => 'smtp'],
];
// Build each framework's real transport before substituting the in-memory one.
// Constructing the transport opens no connection.
$manager = app('mail.manager');
foreach ($profiles as $profile) {
    $settings = PanelMail::smtp($profile + $original['mailers']['smtp']);
    if (method_exists($manager, 'createSymfonyTransport')) {
        $transport = $manager->createSymfonyTransport($settings);
        $stream = $transport->getStream();
        verifyUpgrade($stream->getHost() === $profile['host'] && $stream->getPort() === $profile['port']
            && $stream->isTLS() === ($profile['scheme'] === 'smtps')
            && $transport->isTlsRequired() === ($profile['encryption'] === 'tls'), 'Symfony SMTP settings');
    } else {
        $transport = $manager->createTransport($settings);
        verifyUpgrade($transport->getHost() === $profile['host'] && $transport->getPort() === $profile['port']
            && $transport->getEncryption() === $profile['encryption'], 'legacy SMTP settings');
    }
}
$transports = [];
$observed = [];
Mail::extend('smtp', function ($config) use (&$transports, &$observed) {
    $observed[] = $config;
    return $transports[] = new ArrayTransport();
});
config(['mail.default' => 'smtp']);
$queue = 'mail_check_' . bin2hex(random_bytes(5));
$index = 0;
Queue::before(function ($event) use (&$index, $profiles, $queue) {
    if ($event->job->getQueue() !== $queue) return;
    $profile = $profiles[$index++];
    config([
        'v2board.email_host' => $profile['host'], 'v2board.email_port' => $profile['port'],
        'v2board.email_encryption' => $profile['encryption'], 'v2board.email_username' => "user$index",
        'v2board.email_password' => "fixture-$index", 'v2board.email_from_address' => "from$index@example.test",
    ]);
});
// Process an old Redis envelope and a freshly dispatched job in the same worker.
Queue::pushRaw(file_get_contents(__DIR__ . '/fixtures/SendEmailJob-laravel8.json'), $queue);
Queue::push(new SendEmailJob([
    'email' => 'to2@example.test', 'subject' => 'Fixture 2', 'template_name' => 'notify',
    'template_value' => ['name' => 'Fixture', 'url' => 'https://panel.example.test', 'content' => 'Test'],
], $queue), '', $queue);
verifyUpgrade(Artisan::call('queue:work', ['connection' => 'redis', '--queue' => $queue,
    '--stop-when-empty' => true, '--max-jobs' => 2, '--sleep' => 1]) === 0, 'mail worker');
verifyUpgrade(count($transports) === 2 && $index === 2 && Queue::size($queue) === 0, 'separate mailers');
foreach ($profiles as $i => $profile) {
    $number = $i + 1;
    $smtp = $observed[$i];
    foreach ($profile as $key => $value) verifyUpgrade($smtp[$key] === $value, "SMTP $key");
    verifyUpgrade($smtp['require_tls'] === ($i === 1) && $smtp['username'] === "user$number"
        && $smtp['password'] === "fixture-$number", 'SMTP credentials and TLS');
    $messages = $transports[$i]->messages();
    verifyUpgrade(count($messages) === 1, 'one message per job');
    $message = $messages->first();
    if (method_exists($message, 'getOriginalMessage')) {
        $message = $message->getOriginalMessage();
        $from = $message->getFrom()[0]->getAddress();
        $to = $message->getTo()[0]->getAddress();
    } else {
        $from = array_key_first($message->getFrom());
        $to = array_key_first($message->getTo());
    }
    verifyUpgrade($from === "from$number@example.test" && $to === "to$number@example.test"
        && $message->getSubject() === "Fixture $number", 'envelope and subject');
}
verifyUpgrade(DB::table('v2_mail_log')->whereNull('error')->count() === 2, 'mail logs');
verifyUpgrade(config('mail.mailers') === $original['mailers'] && config('mail.from') === $original['from'],
    'mail settings restored');
echo "Laravel 8 and current mail jobs passed on the same worker. No external delivery.\n";

Mail::extend('smtp', function () { throw new RuntimeException('fixture-private'); });
$failure = (new SendEmailJob([
    'email' => 'failed@example.test', 'subject' => 'Fixture failure', 'template_name' => 'notify',
    'template_value' => [],
]))->handle();
verifyUpgrade($failure['error'] === 'Email delivery failed'
    && !isset($failure['config']['password'])
    && DB::table('v2_mail_log')->where('email', 'failed@example.test')->value('error') === 'Email delivery failed'
    && config('mail.mailers') === $original['mailers'], 'failed transport cleanup and redaction');
config(['v2board' => ['email_host' => 'other.example.test'],
    'mail.mailers.smtp.username' => 'unrelated', 'mail.mailers.smtp.password' => 'unrelated']);
$anonymous = PanelMail::settings();
verifyUpgrade($anonymous['username'] === null && $anonymous['password'] === null, 'no credential inheritance');
echo "Native SMTP setup, failed mail cleanup and profile isolation passed.\n";

// Process the same serialized job again after a simulated transport failure.
// The delivery log keeps the existing failure contract. Only this test requeues a copy.
config(['mail' => $original, 'mail.default' => 'array', 'v2board' => ['app_name' => 'Queue fixture',
    'app_url' => 'https://panel.example.test', 'email_template' => 'classic']]);
$queue = 'presentation_' . bin2hex(random_bytes(5));
$first = NotificationContext::restore(['locale' => 'fa-IR', 'timeZone' => 'Asia/Tehran', 'hourCycle' => 'h12']);
$second = NotificationContext::restore(['locale' => 'ru-RU', 'timeZone' => 'Europe/Berlin', 'dateFormat' => 'DMY']);
$one = MailService::message($first, 'first@example.test', 'remindExpire', ['expiresAt' => 1797627600]);
$two = MailService::message($second, 'second@example.test', 'remindExpire', ['expiresAt' => 1797627600]);
$retry = new SendEmailJob($one, $queue);
Queue::push($retry, '', $queue);
Queue::push(new SendEmailJob($two, $queue), '', $queue);
Queue::push($retry, '', $queue);
Queue::pushRaw(file_get_contents(__DIR__ . '/fixtures/SendEmailJob-laravel8.json'), $queue);

$seen = $after = [];
config(['v2board.panel_preferences.user' => ['enabled' => ['en-US', 'zh-CN'], 'default' => 'zh-CN'],
    'v2board.panel_preferences.display.timeZone' => 'America/New_York']);
app()->setLocale('en-US');
$systemZone = date_default_timezone_get();
Event::listen(MessageSending::class, function ($event) use (&$seen) {
    $seen[] = [app()->getLocale(), $event->message->getSubject(), $event->message->getHtmlBody(),
        array_map(fn ($to) => $to->getAddress(), $event->message->getTo())];
    if (count($seen) === 1) throw new RuntimeException('fixture-only-private');
});
Queue::after(function ($event) use (&$after, $queue) {
    if ($event->job->getQueue() === $queue) $after[] = [app()->getLocale(), date_default_timezone_get()];
});
verifyUpgrade(Artisan::call('queue:work', ['connection' => 'redis', '--queue' => $queue,
    '--stop-when-empty' => true, '--max-jobs' => 4, '--sleep' => 1]) === 0, 'notification worker');
verifyUpgrade(Queue::size($queue) === 0 && array_column($seen, 0) === ['fa-IR', 'ru-RU', 'fa-IR', 'zh-CN']
    && $after === array_fill(0, 4, ['en-US', $systemZone]), 'locale and timezone isolation after failure and success');
verifyUpgrade(array_column($seen, 3) === [['first@example.test'], ['second@example.test'],
    ['first@example.test'], ['to1@example.test']], 'exact recipients across failure, replay and legacy jobs');
verifyUpgrade($seen[0] === $seen[2] && $seen[0][1] === $one['subject'] && $seen[1][1] === $two['subject']
    && str_contains($seen[0][2], '2026-12-19 12:30:00 AM Asia/Tehran (+03:30)')
    && str_contains($seen[1][2], '18-12-2026 22:00:00 Europe/Berlin (+01:00)')
    && $seen[3][1] === 'Fixture 1' && str_contains($seen[3][2], 'lang="zh-CN"'), 'message snapshot, replay and old job');
verifyUpgrade(DB::table('v2_mail_log')->where('email', 'first@example.test')->orderBy('id')->pluck('error')->all()
    === ['Email delivery failed', null] && Mail::mailer()->getSymfonyTransport()->messages()->count() === 3,
    'redacted failure followed by three deliveries in memory');
echo "Redis mail worker passed multilingual failure, replay, policy change and Laravel 8 fallback.\n";
