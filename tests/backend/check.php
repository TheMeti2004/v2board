<?php
// A Laravel console exception handler may print the exception and still exit 0.
$checks = [
    'compatibility' => __DIR__ . '/compatibility.php',
    'integration' => __DIR__ . '/integration.php',
    'negative' => __DIR__ . '/../e2e/negative.php',
    'production' => __DIR__ . '/production.php',
    'runtime' => __DIR__ . '/runtime.php',
];
$check = $checks[$argv[1]];
array_splice($argv, 1, 1);
try {
    require $check;
} catch (Throwable $e) {
    fwrite(STDERR, get_class($e) . ' at ' . basename($e->getFile()) . ':' . $e->getLine() . PHP_EOL);
    if (get_class($e) === RuntimeException::class) fwrite(STDERR, $e->getMessage() . PHP_EOL);
    exit(1);
}
