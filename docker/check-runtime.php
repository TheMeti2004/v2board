<?php
// Run before starting a local service or seeding an isolated test database.
if (PHP_SAPI !== 'cli' || PHP_MAJOR_VERSION !== 8 || PHP_MINOR_VERSION !== 5
    || !in_array($argv[1] ?? null, ['development', 'production'], true)) {
    throw new RuntimeException('Expected PHP 8.5 and an explicit dependency mode');
}
chdir(dirname(__DIR__));
$dev = $argv[1] === 'development';
$read = static fn ($path) => json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
$lock = $read('composer.lock');
$installed = $read('vendor/composer/installed.json');
$packages = $dev ? array_merge($lock['packages'], $lock['packages-dev']) : $lock['packages'];
$actual = array_column($installed['packages'], null, 'name');
if ($installed['dev'] !== $dev || count($actual) !== count($packages)
    || count($actual) !== count($installed['packages'])) {
    throw new RuntimeException('Unexpected dependency set');
}
foreach ($packages as $package) {
    $name = $package['name'];
    $item = $actual[$name] ?? [];
    if (($item['version'] ?? null) !== $package['version']
        || ($item['source']['reference'] ?? null) !== ($package['source']['reference'] ?? null)
        || ($item['dist']['reference'] ?? null) !== ($package['dist']['reference'] ?? null)
        || !is_dir('vendor/' . $name)) {
        throw new RuntimeException("Package differs from composer.lock: $name");
    }
}
require 'vendor/autoload.php';
$version = Illuminate\Foundation\Application::VERSION;
if (!str_starts_with($version, '13.') || $version !== ltrim($actual['laravel/framework']['version'], 'v')
    || Composer\InstalledVersions::isInstalled('phpunit/phpunit') !== $dev) {
    throw new RuntimeException('Unexpected Laravel or PHPUnit runtime');
}
printf("PHP %s, Laravel %s, %d locked packages (%s)\n", PHP_VERSION, $version, count($actual), $argv[1]);
