<?php

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Console\Kernel as ConsoleKernel;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Http\Request;

require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$console = $app->make(ConsoleKernel::class);
$console->bootstrap();
require __DIR__ . '/../e2e/guard.php';
assertTestStack();

function expectRuntime(bool $ok, string $label): void
{
    if (!$ok) throw new RuntimeException("Runtime mismatch: $label");
}

$cached = $argv[1] === 'cached';
expectRuntime($app->configurationIsCached() === $cached, 'configuration cache');
expectRuntime(config('cache.prefix') === 'laravel_cache'
    && $app['cache']->store('redis')->getStore()->getPrefix() === 'laravel_cache:'
    && config('session.cookie') === 'laravel_session'
    && config('horizon.prefix') === 'laravel_horizon:', 'Laravel 8 storage names');
if (isUpgradeTestStack()) {
    $session = $app['session']->driver('array');
    $session->start();
    $session->put('fixture', ['value' => 87]);
    $session->save();
    $stored = $session->getHandler()->read($session->getId());
    expectRuntime(json_decode($stored, true, 512, JSON_THROW_ON_ERROR)['fixture'] === ['value' => 87],
        'framework session uses JSON');
}
expectRuntime($console instanceof App\Console\Kernel, 'console kernel');
$http = $app->make(HttpKernel::class);
expectRuntime($http instanceof App\Http\Kernel, 'HTTP kernel');
$router = $app['router'];
$aliases = $router->getMiddleware();
foreach (['admin' => 'Admin', 'user' => 'User', 'client' => 'Client', 'staff' => 'Staff', 'log' => 'RequestLog'] as $alias => $class) {
    expectRuntime($aliases[$alias] === 'App\\Http\\Middleware\\' . $class, $alias);
}
expectRuntime($aliases['bindings'] === Illuminate\Routing\Middleware\SubstituteBindings::class
    && $router->getMiddlewareGroups()['api'] === [
        App\Http\Middleware\ForceJson::class, App\Http\Middleware\Language::class, 'bindings',
    ], 'API middleware');

// Captured from the Laravel 8 test stack. Avoid instantiating controllers during discovery.
$actual = [];
foreach ($router->getRoutes() as $route) {
    $uri = $route->uri();
    if (strpos($uri, 'api/') !== 0 && $uri !== '/' && $uri !== 'test-admin') continue;
    $actual[] = implode('|', $route->methods()) . ' ' . $uri . ' ' . implode(',', $route->middleware())
        . ' ' . str_replace('App\\Http\\Controllers\\', '', $route->getActionName());
}
sort($actual);
$expected = file(__DIR__ . '/routes.txt', FILE_IGNORE_NEW_LINES);
expectRuntime($expected === $actual, 'routes, missing ' . implode('; ', array_diff($expected, $actual))
    . ', extra ' . implode('; ', array_diff($actual, $expected)));
foreach (['/api/v1/guest/comm/config' => 200, '/api/v1/client/subscribe' => 403,
          '/api/v1/user/checkLogin' => 403, '/api/v1/test-admin/plan/fetch' => 403] as $path => $status) {
    $request = Request::create($path);
    $response = $http->handle($request);
    expectRuntime($response->getStatusCode() === $status && is_array(json_decode($response->getContent(), true)), $path);
    $http->terminate($request, $response);
}

$commands = $console->all();
$expected = [
    'traffic:update' => '* * * * *', 'v2board:statistics' => '10 0 * * *',
    'check:order' => '* * * * *', 'check:commission' => '*/15 * * * *',
    'check:ticket' => '* * * * *', 'check:renewal' => '30 22 * * *',
    'reset:traffic' => '0 0 * * *', 'reset:log' => '0 0 * * *',
    'send:remindMail' => '30 11 * * *', 'horizon:snapshot' => '*/5 * * * *',
];
$events = $app->make(Schedule::class)->events();
expectRuntime(count($events) === count($expected), 'number of scheduled tasks');
foreach (array_keys($expected) as $index => $name) {
    $event = $events[$index];
    expectRuntime(isset($commands[$name]) && $event->onOneServer && $event->withoutOverlapping
        && $event->command === Illuminate\Console\Application::formatCommandString($name)
        && $event->expression === $expected[$name], $name);
}
foreach (['config:cache', 'schedule:run', 'horizon', 'horizon:status', 'queue:work', 'migrate'] as $name) {
    expectRuntime(isset($commands[$name]), $name);
}
echo count($actual) . " routes, middleware, public access and ten commands passed ($argv[1]).\n";
