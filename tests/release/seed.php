<?php
try {
    require 'vendor/autoload.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    require getenv('TRIAL_P11') === '1' ? '/tool/guard.php' : 'tests/e2e/guard.php';
    assertTestStack();
    if (getenv('TRIAL_FRESH') === '1') {
        $admin = DB::table('v2_user')->sole();
        if (!isReleaseFixture() || count(DB::select('SHOW TABLES')) !== 29 ||
            !password_verify(trim(file_get_contents('/site/.admin')), $admin->password)) {
            throw new RuntimeException('Expected a real fresh installation');
        }
        define('TRIAL_INSTALLED_ADMIN', true);
    }
    require 'tests/e2e/seed.php';
} catch (Throwable $e) {
    $error = get_class($e) . ' at ' . basename($e->getFile()) . ':' . $e->getLine();
    fwrite(STDERR, $error . PHP_EOL);
    exit(1);
}
