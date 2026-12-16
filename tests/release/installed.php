<?php
// Compare installed packages and the license report with this runtime's own lock.
function inventory(string $path): array
{
    return json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
}

$path = substr(getenv('COMPOSER'), 0, -5) . '.lock';
$target = inventory('/input/' . basename(getcwd()) . '.json');
if ($target['revision'] !== basename(getcwd()) || $path !== $target['lockPath']
    || $target['lock'] !== hash_file('sha256', $path) || $target['php'] !== PHP_VERSION) {
    throw new RuntimeException('Unexpected package, lock or PHP version');
}
$packages = inventory($path)['packages'];
$licenses = inventory('/tmp/licenses.json')['dependencies'];
$installed = inventory('vendor/composer/installed.json');
$actual = array_column($installed['packages'], null, 'name');
if ($installed['dev'] || count($actual) !== count($packages) || count($licenses) !== count($packages)) {
    throw new RuntimeException('Unexpected package count or dev dependencies');
}
foreach ($packages as $package) {
    $name = $package['name'];
    $item = $actual[$name];
    if ($item['version'] !== $package['version'] || $item['source']['reference'] !== $package['source']['reference']
        || !$package['license'] || $licenses[$name]['license'] !== $package['license']
        || ltrim($licenses[$name]['version'], 'v') !== ltrim($package['version'], 'v')) {
        throw new RuntimeException("Installed package or license mismatch: $name");
    }
}
require 'vendor/autoload.php';
$version = Illuminate\Foundation\Application::VERSION;
if ($version !== $target['laravel']) {
    throw new RuntimeException('Unexpected Laravel or PHP version');
}
echo json_encode(['php' => PHP_VERSION, 'laravel' => $version, 'lock' => hash_file('sha256', $path),
    'licenses' => $licenses], JSON_THROW_ON_ERROR);
