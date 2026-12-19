<?php
// Disposable container only. Use install.mjs so both the source tree and all data stores are isolated.
function checkInstall(bool $ok, string $step): void
{
    if (!$ok) {
        fwrite(STDERR, "Installation test failed at $step\n");
        exit(1);
    }
}

checkInstall(getcwd() === '/var/www/html' && is_file('/fixture/source.tar') && file_exists('.env') === isset($argv[1])
    && preg_match('/^v2-install-[a-f0-9]{20}$/D', getenv('P92_PROJECT'))
    && strlen(getenv('P92_PASSWORD')) === 48, 'isolated project');
require 'vendor/autoload.php';
checkInstall(PHP_MAJOR_VERSION === 8 && PHP_MINOR_VERSION === 5
    && str_starts_with(Illuminate\Foundation\Application::VERSION, '13.'), 'runtime');
// A new PHP process must read the generated .env, authenticate and access an admin-only endpoint.
if ($argv[1] ?? false) {
    $password = stream_get_contents(STDIN);
    $_ENV['REDIS_HOST'] = 'redis';
    $app = require 'bootstrap/app.php';
    $http = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $email = $argv[1];
    $request = Illuminate\Http\Request::create('/api/v1/passport/auth/login','POST',compact('email','password'));
    $request->headers->set('Accept','application/json');
    $response = $http->handle($request);
    $data = json_decode($response->getContent(),true)['data'] ?? [];
    checkInstall($response->getStatusCode() === 200 && !empty($data['auth_data']) && $data['is_admin'], 'admin login');
    $preferences = App\Support\PanelPreferences::forPanel('user');
    checkInstall(config('frontend.install_version') === '1' && !$preferences['readLegacy']
        && $preferences['default'] === 'en-US' && $preferences['display']['timeZone'] === 'UTC'
        && !in_array(true, $preferences['features'], true)
        && config('app.timezone') === 'UTC'
        && $preferences['operationalTimeZone'] === config('app.timezone'), 'fresh panel defaults and operational time');
    $http->terminate($request, $response);
    $path = '/api/v1/' . hash('crc32b', config('app.key')) . '/plan/fetch';
    $request = Illuminate\Http\Request::create($path);
    $request->headers->set('Authorization', $data['auth_data']);
    $response = $http->handle($request);
    checkInstall($response->getStatusCode() === 200 && json_decode($response->getContent(),true)['data'] === [], 'admin permission');
    $http->terminate($request, $response);
    exit(0);
}
$pdo = new PDO('mysql:host=mysql;port=3306;charset=utf8mb4', 'root', getenv('P92_PASSWORD'));
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$secret = 'space $' . '{APP_NAME} # \'" \\ = ' . bin2hex(random_bytes(6));
$email = 'installer@example.test';
$schema = file_get_contents('database/install.sql');
checkInstall(!preg_match('/^\s*(?:DROP|TRUNCATE|DELETE)\b/im', $schema), 'create-only SQL');
$tables = static function ($name) use ($pdo) {
    $stmt = $pdo->prepare('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=?');
    $stmt->execute([$name]);
    return $stmt->fetchAll(PDO::FETCH_COLUMN);
};

function child(array $args, bool $success, string $label, string $input = '', ?string $directory = null): string
{
    global $secret;
    $process = proc_open($args, [['pipe','r'], ['pipe','w'], ['redirect',1]], $pipes, $directory);
    checkInstall(is_resource($process), 'child process');
    fwrite($pipes[0], $input);
    fclose($pipes[0]);
    $output = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $status = proc_close($process);
    checkInstall(!str_contains($output, $secret) && !str_contains($output, getenv('P92_PASSWORD')), 'quiet credentials');
    if (($status === 0) !== $success) {
        if (preg_match('/^Calendar (?:check failed:|exception) [^\r\n]{1,125}/m',$output,$hint)) {
            fwrite(STDERR,$hint[0]."\n");
        }
        // Show only known progress labels. Never print command input, raw SQL exceptions or generated keys.
        foreach (['Database is not empty', 'Missing database-wide', 'Installation failed', 'Existing configuration',
            'Unsupported value', 'Expected a dedicated', 'Installation complete', 'MySQL database or authenticated',
            'Environment settings', 'Unexpected statement', 'Incomplete installation', 'Unexpected schema',
            'Expected a fresh local', 'Check MySQL', 'Fatal error', 'Parse error', 'Incompatible preferences table', 'Expected an existing V2Board MySQL installation', 'isolated project', 'admin login', 'admin permission', 'lock file', 'could not be resolved', 'override before installation'] as $hint) {
            if (str_contains($output, $hint)) fwrite(STDERR, "$hint\n");
        }
        checkInstall(false, "$label (exit $status)");
    }
    return $output;
}

foreach (['fixture_shell','fixture_ok','fixture_partial','fixture_full','fixture_limited','fixture_locked'] as $database) {
    $pdo->exec("CREATE DATABASE $database");
}
$pdo->exec("CREATE USER 'fixture'@'%' IDENTIFIED BY " . $pdo->quote($secret));
foreach (['fixture_shell','fixture_ok','fixture_partial','fixture_full','fixture_locked'] as $database) {
    $pdo->exec("GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES ON $database.* TO 'fixture'@'%'");
}
$pdo->exec("GRANT SELECT, INSERT, UPDATE, DELETE, CREATE ON fixture_limited.* TO 'fixture'@'%'");
$pdo->exec('CREATE TABLE fixture_full.sentinel (id int)');
$pdo->exec('INSERT INTO fixture_full.sentinel VALUES (123)');
$install = static function ($db, $ok = false, $address = null, $password = null) use ($secret, $email) {
    $input = implode("\n", ['mysql',$db,'fixture',$password ?? $secret,$address ?? $email]) . "\n";
    $output = child([PHP_BINARY,'artisan','v2board:install'], $ok, $db, $input);
    if (!$ok) {
        checkInstall(!file_exists('.env'), "$db preserved absent file");
        $reasons = ['fixture_full'=>'not empty','fixture_limited'=>'Missing database-wide',
            'fixture_locked'=>'Another installation','fixture_partial'=>'Installation failed'];
        if ($db === 'fixture_partial' && !str_contains(file_get_contents('database/install.sql'), 'BAD_SQL_TYPE')) {
            $reasons[$db] = 'not empty';
        }
        if (isset($reasons[$db])) checkInstall(str_contains($output,$reasons[$db]), "$db refusal reason");
    }
    return $output;
};
file_put_contents('.env.backup', 'existing installation');
checkInstall(str_contains(child([PHP_BINARY,'artisan','v2board:install'], false, 'lost env with backup'),
    'Existing installation files'), 'detect previous installation');
rename('.env.backup','.preserved-backup');
checkInstall(str_contains(child([PHP_BINARY,'artisan','v2board:install','--operational-timezone=Europe/Berlin'],
    false,'unsupported timezone'), 'Unsupported operational timezone'), 'reject unsupported timezone');
checkInstall(str_contains(child(['env','PANEL_OPERATIONAL_TIMEZONE=UTC',PHP_BINARY,'artisan','v2board:install'],
    false,'inherited timezone'), 'override before installation'), 'reject inherited timezone');
$install('fixture_full');
checkInstall($tables('fixture_full') === ['sentinel'] && (int) $pdo->query('SELECT id FROM fixture_full.sentinel')->fetchColumn() === 123, 'existing data');
$install('fixture_limited');
checkInstall(!$tables('fixture_limited'), 'missing REFERENCES refused before DDL');
$install('fixture_ok', false, 'bad-email');
$install('fixture_ok', false, null, 'wrong password');
checkInstall(!$tables('fixture_ok'), 'invalid input');
$lock = $pdo->quote(hash('sha256', 'v2board-install-fixture_locked'));
$pdo->query("SELECT GET_LOCK($lock, 0)")->fetchColumn();
$install('fixture_locked');
checkInstall(!$tables('fixture_locked'), 'concurrent install');
$pdo->query("SELECT RELEASE_LOCK($lock)")->fetchColumn();

$badSql = str_replace('CREATE TABLE ' . chr(96) . 'v2_plan' . chr(96) . ' (',
    'CREATE TABLE ' . chr(96) . 'v2_plan' . chr(96) . ' ( invalid_column BAD_SQL_TYPE,', $schema);
checkInstall($badSql !== $schema, 'broken SQL fixture');
file_put_contents('database/install.sql', $badSql);
$install('fixture_partial');
$partial = $tables('fixture_partial');
checkInstall(count($partial) > 0 && count($partial) < 29 && !in_array('v2_user', $partial, true), 'partial DDL stopped');
file_put_contents('database/install.sql', $schema);
$install('fixture_partial');
checkInstall($tables('fixture_partial') === $partial, 'no destructive retry');
echo "Refused populated, underprivileged, invalid, busy and incomplete databases.\n";

$output = $install('fixture_ok', true);
checkInstall(preg_match('/Administrator password: ([0-9a-f]{32})/', $output, $match) === 1, 'admin password');
$env = file_get_contents('.env');
$settings = Dotenv\Dotenv::parse($env);
checkInstall(($settings['PANEL_INSTALL_VERSION'] ?? null) === '1' && ($settings['PANEL_OPERATIONAL_TIMEZONE'] ?? null) === 'UTC', 'fresh installer markers');
checkInstall($settings['DB_PASSWORD'] === $secret && $settings['DB_DATABASE'] === 'fixture_ok'
    && str_contains($output, hash('crc32b', $settings['APP_KEY'])), 'password and app key');
checkInstall((fileperms('.env') & 0077) === 0, 'private permissions');
$checkAdmin = static function ($db, $address, $password) use ($pdo, $tables) {
    checkInstall(count($tables($db)) === 29 && in_array('v2_user_preference', $tables($db), true), "$db schema");
    $users = $pdo->query("SELECT * FROM $db.v2_user")->fetchAll(PDO::FETCH_ASSOC);
    checkInstall(count($users) === 1 && (int)$users[0]['is_admin'] === 1 && $users[0]['email'] === $address &&
        password_verify($password,$users[0]['password']) && strlen($users[0]['uuid']) === 36 &&
        strlen($users[0]['token']) === 32, "$db valid administrator");
    return $users;
};
$first = $checkAdmin('fixture_ok', $email, $match[1]);
child([PHP_BINARY,__FILE__,$email],true,'interactive admin session',$match[1]);
child([PHP_BINARY,'artisan','v2board:install'],false,'refuse repeat');
checkInstall(str_contains(child([PHP_BINARY,'artisan','v2board:update'],false,'historical update disabled'),
    'Historical SQL replay is disabled'), 'blocked historical SQL');
child(['sh','init.sh'],false,'init preserves existing installation');
child(['sh','update.sh'],false,'update needs release arguments');
checkInstall($env === file_get_contents('.env') && $first === $checkAdmin('fixture_ok',$email,$match[1]), 'unchanged key and admin');
echo "Interactive Artisan install and repeat protection passed with special characters.\n";

// Compare identical business events against the last pre-P11 release and its calendar-only backport.
$cache = static function (bool $enabled, ?string $directory = null): void {
    child(['env','REDIS_HOST=redis',PHP_BINARY,'artisan',$enabled ? 'config:cache' : 'config:clear'],
        true, 'calendar configuration', '', $directory);
};
$probe = static function (string $zone, bool $cached, string $mode, ?string $directory = null): string {
    if ($directory === null) {
        // Only this disposable container runs FPM. Allow its service group to read the private file.
        checkInstall(chgrp('.env', 'www-data') && chmod('.env', 0640), 'FPM environment access');
        $web = child(['env','-i','REDIS_HOST=redis','REQUEST_METHOD=GET','SCRIPT_NAME=/index.php',
            'SCRIPT_FILENAME=' . getcwd() . '/public/index.php','REQUEST_URI=/api/v1/guest/comm/config',
            'HTTP_HOST=localhost','HTTP_ACCEPT=application/json','cgi-fcgi','-bind','-connect','127.0.0.1:9000'],
            true, 'FPM request');
        checkInstall(chmod('.env', 0600), 'private environment restored');
        $json = json_decode(explode("\r\n\r\n", $web, 2)[1] ?? '', true);
        checkInstall(!str_contains($web, 'Status:') && ($json['data']['preferences']['operationalTimeZone'] ?? null) === $zone,
            'FPM guest calendar ' . $mode);
    }
    $out = child(['env','REDIS_HOST=redis', PHP_BINARY,__DIR__.'/calendar-runtime.php',$zone,
        $cached ? 'cached' : 'uncached',$mode], true, "calendar $mode $zone", '', $directory);
    if ($mode === 'reject' || $mode === 'probe') {
        checkInstall(str_contains($out, $mode === 'reject' ? 'Incompatible rollback refused' : 'Calendar probe OK'), $mode);
        return '';
    }
    checkInstall(preg_match('/Ledger ([0-9a-f]{64})/', $out, $hash) === 1, "completed ledger $mode");
    return $hash[1];
};
$legacy = preg_replace('/^PANEL_(?:INSTALL_VERSION|OPERATIONAL_TIMEZONE)=.*\R?/m','',$env);
try {
    file_put_contents('/tmp/prior/.env', $legacy);
    file_put_contents('.env', $legacy);
    $baseline = $probe('Asia/Shanghai', false, 'baseline', '/tmp/prior');
    checkInstall($baseline === $probe('Asia/Shanghai', false, 'candidate'), 'legacy ledger');
    file_put_contents('.env', $legacy . "\nPANEL_OPERATIONAL_TIMEZONE=UTC\n");
    $probe('Asia/Shanghai', false, 'probe');
    file_put_contents('.env', $legacy . "\nPANEL_INSTALL_VERSION=2\nPANEL_OPERATIONAL_TIMEZONE=UTC\n");
    $probe('Asia/Shanghai', false, 'probe');
    file_put_contents('.env', $legacy . "\nPANEL_INSTALL_VERSION=1\n");
    $cache(true);
    checkInstall($baseline === $probe('Asia/Shanghai', true, 'display'), 'marker-only ledger with UTC display');
    echo "Legacy ledger matches pre-P11 with and without a display override.\n";
    $cache(false);
    file_put_contents('.env', $env);
    $utc = $probe('UTC', false, 'candidate');
    checkInstall($utc !== $baseline, 'distinct UTC boundaries');
    $cache(true);
    checkInstall($utc === $probe('UTC', true, 'display'), 'UTC ledger with Tehran display');
    file_put_contents('/tmp/prior/.env', $env);
    $probe('Asia/Shanghai', false, 'reject', '/tmp/prior');
    checkInstall(copy('/fixture/compatible.php','/tmp/prior/config/app.php'), 'calendar backport');
    $cache(true, '/tmp/prior');
    checkInstall($utc === $probe('UTC', true, 'rollback', '/tmp/prior'), 'compatible rollback ledger');
    checkInstall($utc === $probe('UTC', true, 'candidate'), 'return to UTC candidate');
    echo "UTC ledger, incompatible rollback refusal, compatible rollback and return passed.\n";
} finally {
    file_put_contents('.env', $env);
    $cache(false);
}
checkInstall($env === file_get_contents('.env') && $first === $checkAdmin('fixture_ok',$email,$match[1]), 'restored test data');

// Exercise the upgrade on restored, disposable pre-001 data. Never replay the installer on it.
$upgradeSql = trim(file_get_contents('database/upgrades/001_user_preferences.sql'));
checkInstall(str_ends_with(trim($schema), str_replace('CREATE TABLE IF NOT EXISTS ', 'CREATE TABLE ', $upgradeSql)),
    'versioned schema matches installer');
$pdo->exec('INSERT INTO fixture_ok.v2_user SET email="sample@example.test", password="test", uuid=UUID(), token=MD5(UUID()), created_at=1, updated_at=1, balance=12345, expired_at=1793514600');
$original = $pdo->query('SELECT * FROM fixture_ok.v2_user ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
foreach (['fixture_backup' => 'fixture_ok', 'fixture_copy' => 'fixture_backup'] as $target => $source) {
    $pdo->exec("CREATE DATABASE $target");
    foreach (array_diff($tables($source), ['v2_user_preference']) as $table) {
        $pdo->exec("CREATE TABLE $target.$table LIKE $source.$table");
        $pdo->exec("INSERT INTO $target.$table SELECT * FROM $source.$table");
    }
    checkInstall(count($tables($target)) === 28 &&
        $pdo->query("SELECT * FROM $target.v2_user ORDER BY id")->fetchAll(PDO::FETCH_ASSOC) === $original, 'backup and restore');
}
$pdo->exec("GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES ON fixture_copy.* TO 'fixture'@'%'");
$upgrade = ['env', 'DB_DATABASE=fixture_copy', PHP_BINARY, 'artisan', 'v2board:preferences-upgrade'];
checkInstall(str_contains(child($upgrade,true,'upgrade preview'),'001 pending') && count($tables('fixture_copy')) === 28,
    'dry run never writes');
$upgrade[] = '--apply';
checkInstall(str_contains(child($upgrade,true,'upgrade apply'),'001 ready') && count($tables('fixture_copy')) === 29,
    'first additive upgrade');
$pdo->exec("INSERT INTO fixture_copy.v2_user_preference VALUES (1,'admin','{\"language\":\"ru-RU\"}',1)");
checkInstall(str_contains(child($upgrade,true,'upgrade repeat'),'001 ready') &&
    $pdo->query('SELECT * FROM fixture_copy.v2_user ORDER BY id')->fetchAll(PDO::FETCH_ASSOC) === $original &&
    $pdo->query('SELECT revision FROM fixture_copy.v2_user_preference')->fetchColumn() == 1, 'data survives replay');
$pdo->exec("DELETE FROM fixture_copy.v2_user WHERE id=1");
checkInstall(!$pdo->query('SELECT COUNT(*) FROM fixture_copy.v2_user_preference')->fetchColumn(), 'owner cascade');
$pdo->exec("CREATE TABLE fixture_full.v2_user LIKE fixture_ok.v2_user");
$pdo->exec("CREATE TABLE fixture_full.v2_user_preference (sentinel int)");
$pdo->exec("INSERT INTO fixture_full.v2_user_preference VALUES (321)");
$upgrade[1] = 'DB_DATABASE=fixture_full';
checkInstall(str_contains(child($upgrade,false,'incompatible table'),'Incompatible preferences table') &&
    (int) $pdo->query("SELECT sentinel FROM fixture_full.v2_user_preference")->fetchColumn() === 321,
    'reject a conflicting table without altering its contents');
echo "Preferences 001 backup, restore, dry run, replay, account deletion and incompatible table checks passed.\n";

checkInstall(!$tables('v2board'), 'clean Docker database');
copy('/fixture/.env','.env');
$local = file_get_contents('.env');
child([PHP_BINARY,'docker/local-admin.php'],false,'missing explicit Docker opt-in');
checkInstall(!$tables('v2board') && !file_exists('.local-admin.txt'), 'no implicit install');
$command = [PHP_BINARY,'docker/local-admin.php','--fresh'];
child($command,true,'fresh local Docker installation');
$credentials = file_get_contents('.local-admin.txt');
checkInstall(preg_match('/PASSWORD=([0-9a-f]{32})/', $credentials, $match) === 1, 'credentials file');
$first = $checkAdmin('v2board','admin@example.com',$match[1]);
child([PHP_BINARY,__FILE__,'admin@example.com'],true,'Docker admin session',$match[1]);
checkInstall($utc === $probe('UTC', false, 'candidate'), 'Docker and Artisan UTC ledgers');
$cache(true);
$probe('UTC', true, 'probe');
$cache(false);
echo "Docker and Artisan agree across PHP-FPM, HTTP, CLI, Redis, scheduler and cached config.\n";
child($command,false,'preserve existing credentials');
checkInstall(file_get_contents('.local-admin.txt') === $credentials, 'credentials unchanged');
rename('.local-admin.txt','.saved-admin');
child($command,false,'existing database with lost credentials file');
checkInstall(!file_exists('.local-admin.txt') && file_get_contents('.env') === $local
    && $first === $checkAdmin('v2board','admin@example.com',$match[1]), 'no second admin or key');
echo "Docker installation passed. Both installs produced 29 tables and one administrator each.\n";

rename('.env','.saved-env');
$lock = hash_file('sha256', 'composer.lock');
$input = implode("\n", ['mysql','fixture_shell','fixture',$secret,$email]) . "\n";
$output = child(['sh','init.sh'],true,'fresh installer shell',$input);
checkInstall(preg_match('/Administrator password: ([0-9a-f]{32})/', $output, $match) === 1, 'shell credentials');
$checkAdmin('fixture_shell',$email,$match[1]);
checkInstall(hash_file('sha256','composer.lock') === $lock, 'unchanged dependency lock');
child([PHP_BINARY,__FILE__,$email],true,'no-dev shell admin session',$match[1]);
echo "init.sh passed offline with the locked packages. All three administrators authenticated.\n";
