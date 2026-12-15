<?php

use App\Models\User;
use App\Utils\Helper;
use Illuminate\Contracts\Console\Kernel;

require __DIR__ . '/../vendor/autoload.php';
$app = require __DIR__ . '/../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (!$app->environment('local') || config('database.connections.mysql.host') !== 'mysql') {
    throw new RuntimeException('Only for the local Compose database.');
}

$path = config('v2board.secure_path', config('v2board.frontend_admin_path', hash('crc32b', config('app.key'))));
$url = config('app.url') . '/' . $path;
echo "Admin URL: $url\n";
if (User::where('is_admin', 1)->exists()) {
    exit("Existing administrator preserved.\n");
}

$file = base_path('.local-admin.txt');
$handle = fopen($file, 'x');
if (!$handle) {
    throw new RuntimeException('Cannot create credentials file. Check for an existing .local-admin.txt.');
}
$password = bin2hex(random_bytes(16));
$user = new User();
$user->email = 'admin@example.com';
$user->password = password_hash($password, PASSWORD_DEFAULT);
$user->uuid = Helper::guid(true);
$user->token = Helper::guid();
$user->is_admin = 1;
if (!fwrite($handle, "URL=$url\nEMAIL={$user->email}\nPASSWORD=$password\n")) {
    throw new RuntimeException('Failed to write local credentials.');
}
fclose($handle);
$user->saveOrFail();
echo "Local credentials saved to .local-admin.txt\n";
