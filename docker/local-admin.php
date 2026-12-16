<?php

use App\Support\FreshInstallation;
use Illuminate\Contracts\Console\Kernel;

if (PHP_SAPI !== 'cli' || array_slice($argv, 1) !== ['--fresh']) {
    fwrite(STDERR, "Fresh Docker installs only. Use php docker/local-admin.php --fresh\n");
    exit(1);
}

require __DIR__ . '/../vendor/autoload.php';
$app = require __DIR__ . '/../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

try {
    $db = config('database.connections.mysql');
    if (!$app->environment('local') || $app->configurationIsCached() || !is_file(base_path('.env')) ||
        is_link(base_path('.env')) || file_exists(config_path('v2board.php')) || !config('app.key') ||
        config('database.default') !== 'mysql' || $db['host'] !== 'mysql' || $db['database'] !== 'v2board' ||
        $db['username'] !== 'v2board' || $db['url'] || $db['unix_socket'] || (int) $db['port'] !== 3306) {
        throw new DomainException('Expected a fresh local Compose installation.');
    }
    $url = config('app.url') . '/' . hash('crc32b', config('app.key'));
    $email = 'admin@example.com';
    $password = bin2hex(random_bytes(16));
    FreshInstallation::install($db, $email, $password, base_path('.local-admin.txt'),
        "URL=$url\nEMAIL=$email\nPASSWORD=$password\n");
    echo "Schema installed. Local credentials saved to .local-admin.txt\n";
} catch (Throwable $error) {
    $message = $error instanceof DomainException ? $error->getMessage() : 'Check MySQL and inspect for partial tables.';
    fwrite(STDERR, "Local install stopped. $message\n");
    exit(1);
}
