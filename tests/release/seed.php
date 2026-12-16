<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
require 'tests/e2e/guard.php';
assertTestStack();
require 'tests/e2e/seed.php';
