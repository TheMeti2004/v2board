<?php

use Composer\InstalledVersions;
use Illuminate\Redis\Connectors\PhpRedisConnector;
use Laravel\Horizon\Horizon;

function requireCheck(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

function readJson(string $path): array
{
    return json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
}

if (PHP_SAPI === 'cli' && ($argv[1] ?? null) === '--compare-fpm') {
    $parts = explode("\r\n\r\n", file_get_contents('/tmp/fpm-response'), 2);
    requireCheck(count($parts) === 2 && !str_contains($parts[0], 'Status:'), 'FastCGI request failed');
    $result = json_decode($parts[1], true, 512, JSON_THROW_ON_ERROR);
    requireCheck($result['sapi'] === 'fpm-fcgi', 'Expected a live PHP-FPM worker');
    $result['sapi'] = 'cli';
    requireCheck($result === readJson('/tmp/cli-result.json'), 'FPM and CLI differ');
    echo "FPM matches CLI, including MySQL and Redis checks.\n";
    exit(0);
}

$root = '/var/www/html';
$dev = getenv('VERIFY_MODE') === 'development';
requireCheck($dev || getenv('VERIFY_MODE') === 'production', 'Invalid check mode');
requireCheck(PHP_MAJOR_VERSION === 8 && PHP_MINOR_VERSION === 5, 'PHP 8.5 required');
$extensions = [
    'bcmath', 'ctype', 'curl', 'dom', 'fileinfo', 'filter', 'hash', 'mbstring', 'openssl',
    'pcntl', 'pcre', 'pdo', 'pdo_mysql', 'posix', 'redis', 'session', 'sockets', 'sodium',
    'tokenizer', 'xml',
];
if ($dev) $extensions[] = 'pdo_sqlite';
foreach ($extensions as $ext) requireCheck(extension_loaded($ext), "Missing PHP extension: $ext");
requireCheck(version_compare(phpversion('redis'), '6.3.0', '>='), 'phpredis too old');

$manifest = readJson("$root/composer.json");
$lock = readJson("$root/composer.lock");
requireCheck($manifest['minimum-stability'] === 'stable' && $lock['minimum-stability'] === 'stable'
    && empty($lock['stability-flags']) && !isset($manifest['config']['platform'])
    && !isset($lock['platform-overrides']), 'Use stable packages on the real platform');
requireCheck(!isset($manifest['config']['audit']) && !isset($manifest['config']['policy']),
    'Review changes to the target audit policy');

$expected = $lock['packages'];
if ($dev) $expected = array_merge($expected, $lock['packages-dev']);
$index = static function (array $packages): array {
    $map = [];
    foreach ($packages as $package) {
        $map[$package['name']] = [
            $package['version'],
            $package['source']['reference'] ?? null,
            $package['dist']['reference'] ?? null,
        ];
    }
    ksort($map);
    return $map;
};
$installed = readJson("$root/vendor/composer/installed.json");
requireCheck($installed['dev'] === $dev && count($installed['packages']) === count($expected)
    && $index($installed['packages']) === $index($expected),
    'Installed versions or references differ from the lock file');

require "$root/vendor/autoload.php";
requireCheck(InstalledVersions::isInstalled('phpunit/phpunit') === $dev, 'Incorrect PHPUnit availability');
requireCheck(!$dev || str_starts_with(InstalledVersions::getVersion('phpunit/phpunit'), '12.'), 'Expected PHPUnit 12');
requireCheck(str_starts_with(InstalledVersions::getVersion('laravel/tinker'), '3.'), 'Expected Tinker 3');
requireCheck(class_exists(Horizon::class), 'Horizon autoload failed');
$framework = require "$root/bootstrap/app.php";
requireCheck(str_starts_with($framework->version(), '13.'), 'Unexpected Laravel major');

$db = new PDO('mysql:host=mysql85;dbname=upgrade_test', 'upgrade_only', getenv('DB_PASSWORD'));
requireCheck($db->query('SELECT DATABASE()')->fetchColumn() === 'upgrade_test', 'MySQL check failed');
$redis = (new PhpRedisConnector())->connect(['host' => 'redis85', 'port' => 6379, 'database' => 0], []);
$key = 'upgrade:' . bin2hex(random_bytes(12));
$redis->setex($key, 30, 'ready');
requireCheck($redis->get($key) === 'ready', 'Redis round trip failed');
$redis->del($key);

$result = json_encode([
    'mode' => getenv('VERIFY_MODE'), 'sapi' => PHP_SAPI, 'php' => PHP_VERSION,
    'laravel' => $framework->version(), 'horizon' => InstalledVersions::getPrettyVersion('laravel/horizon'),
    'phpredis' => phpversion('redis'), 'packages' => count($expected),
    'extensions' => array_combine($extensions, array_map('phpversion', $extensions)),
    'lock' => hash_file('sha256', "$root/composer.lock"), 'mysql' => true, 'redis' => true,
], JSON_THROW_ON_ERROR);
if (PHP_SAPI === 'cli') file_put_contents('/tmp/cli-result.json', $result);
echo $result . PHP_EOL;
