<?php

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;

$root = '/var/www/html';
require "$root/vendor/autoload.php";
$app = require "$root/bootstrap/app.php";
try {
    $kernel = $app->make(Kernel::class);
    $request = Request::create('https://panel.example.test/api/v1/health');
    $response = $kernel->handle($request);
    $data = json_decode($response->getContent(), true);
    if ($response->getStatusCode() !== 200 || ($data['data']['status'] ?? null) !== 'ok'
        || ($data['data']['checks'] ?? []) !== ['mysql' => true, 'redis' => true]) {
        throw new RuntimeException('Unexpected application health response: ' . $response->getStatusCode());
    }
    $kernel->terminate($request, $response);
    echo "v2board-health-ok " . PHP_SAPI . "\n";
} catch (Throwable $e) {
    if (PHP_SAPI === 'cli') fwrite(STDERR, get_class($e) . ' at ' . $e->getFile() . ':' . $e->getLine() . PHP_EOL);
    exit(1);
}
