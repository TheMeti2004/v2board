<?php
// Linux CLI. Run the verifier from a trusted checkout outside the incoming tree.
use App\Support\FrontendPreview;

if (PHP_SAPI !== 'cli') exit(1);
require_once dirname(__DIR__) . '/app/Support/FrontendPreview.php';
require_once __DIR__ . '/release-calendar.php';

function checkRelease(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}

function verifyRelease(string $dir, string $revision, string $pin): void
{
    $raw = @file_get_contents($dir . '/release.json');
    checkRelease($raw && hash_equals($pin, hash('sha256', $raw)), 'Release digest mismatch');
    $meta = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    checkRelease(($meta['format'] ?? null) === 1 && ($meta['revision'] ?? null) === $revision,
        'Release revision mismatch');
    checkRelease(isset($meta['source']['artisan'], $meta['source']['frontend/package-lock.json'],
        $meta['files']['public/build/v2board/manifest.json']), 'Incomplete inventory');
    foreach ([$meta['source'], $meta['files']] as $files) {
        foreach ($files as $relative => $digest) {
            if (strpos($relative, 'storage/') === 0 && basename($relative) === '.gitignore' && is_link("$dir/storage")) {
                continue;
            }
            $file = "$dir/$relative";
            checkRelease(is_file($file) && !is_link($file) && realpath($file) === $file &&
                hash_file('sha256', $file) === $digest, "Missing or changed file: $relative");
        }
    }
    foreach (['admin', 'user'] as $panel) {
        checkRelease(FrontendPreview::manifest("$dir/public/build/v2board", $panel, $meta['files']) !== null,
            "Incomplete $panel build");
    }
}

function checkCleanPackage(string $dir): void
{
    $meta = json_decode(file_get_contents("$dir/release.json"), true, 512, JSON_THROW_ON_ERROR);
    $expected = $meta['source'] + $meta['files'] + ['release.json' => true];
    $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
    foreach ($iterator as $file) {
        $path = substr($file->getPathname(), strlen($dir) + 1);
        checkRelease(!$file->isLink() && $file->isFile() && isset($expected[$path]), "Unlisted file: $path");
    }
    foreach (['vendor', '.env', 'config/v2board.php', 'bootstrap/cache/config.php', 'frontend/node_modules'] as $name) {
        checkRelease(!file_exists("$dir/$name"), "Unexpected local path: $name");
    }
}

// Use the trusted inventory, never the active shell's COMPOSER setting.
function checkDependencies(string $dir, string $revision, string $profile): void
{
    $p8 = $revision === 'b5dfb28206685a86790cd117846b4f1cfe38c269';
    checkRelease($profile === 'root' || ($p8 && $profile === 'p8-php85'), 'Invalid dependency profile');
    $legacy = $p8 && $profile === 'root';
    checkRelease(PHP_MAJOR_VERSION === 8 && PHP_MINOR_VERSION === ($legacy ? 2 : 5), 'Unexpected PHP version');
    $lock = $profile === 'root' ? 'composer.lock' : 'docker/php85/composer.lock';
    $read = static fn ($path) => json_decode(file_get_contents("$dir/$path"), true, 512, JSON_THROW_ON_ERROR);
    $meta = $read('release.json');
    checkRelease(isset($meta['source'][$lock]), 'Missing trusted dependency lock');
    $expected = $read($lock)['packages'];
    foreach (['autoload.php', 'composer/installed.json', 'composer/installed.php'] as $file) {
        $path = "$dir/vendor/$file";
        checkRelease(is_file($path) && realpath($path) === $path, 'Missing installed dependencies');
    }
    $installed = $read('vendor/composer/installed.json');
    $actual = array_column($installed['packages'], null, 'name');
    checkRelease($installed['dev'] === false && count($expected) === count($actual)
        && count($actual) === count($installed['packages']), 'Unexpected installed package set');
    foreach ($expected as $package) {
        $name = $package['name'];
        $item = $actual[$name] ?? [];
        checkRelease(($item['version'] ?? null) === $package['version']
            && ($item['source']['reference'] ?? null) === ($package['source']['reference'] ?? null)
            && ($item['dist']['reference'] ?? null) === ($package['dist']['reference'] ?? null)
            && is_dir("$dir/vendor/$name") && realpath("$dir/vendor/$name") === "$dir/vendor/$name",
            "Installed package mismatch: $name");
    }
    require_once "$dir/vendor/autoload.php";
    foreach ($expected as $package) {
        $name = $package['name'];
        checkRelease(Composer\InstalledVersions::getPrettyVersion($name) === $package['version']
            && Composer\InstalledVersions::getReference($name) === ($package['source']['reference'] ?? $package['dist']['reference'] ?? null),
            "Runtime package mismatch: $name");
    }
    $version = Illuminate\Foundation\Application::VERSION;
    checkRelease(str_starts_with($version, $legacy ? '8.' : '13.')
        && $version === ltrim($actual['laravel/framework']['version'], 'v'), 'Unexpected Laravel version');
}

function checkWorkerMode(string $path, array $user, int $needed): void
{
    $stat = stat($path);
    checkRelease((bool) $stat, "Missing runtime path: $path");
    $group = posix_getgrgid($stat['gid']);
    $member = $stat['gid'] === $user['gid'] || in_array($user['name'], $group['members'] ?? [], true);
    $shift = $stat['uid'] === $user['uid'] ? 6 : ($member ? 3 : 0);
    checkRelease((($stat['mode'] >> $shift) & $needed) === $needed, "Missing PHP-FPM access: $path");
}

function checkReleaseAccess(string $dir, string $shared, array $config): void
{
    $user = posix_getpwnam(getenv('V2BOARD_WEB_USER') ?: 'www-data');
    checkRelease($user && $user['uid'] !== 0, 'Specify an unprivileged PHP-FPM user');
    checkRelease((fileperms("$shared/.env") & 0007) === 0, 'Shared environment must be private');
    $views = "$dir/bootstrap/cache/views";
    checkRelease(($config['view']['compiled'] ?? null) === $views && realpath($views) === $views,
        'Expected this release to use its own compiled views directory');
    $theme = $config['v2board']['frontend_theme'] ?? 'default';
    $paths = [
        $views => 7, "$dir/public/index.php" => 4, "$dir/vendor/autoload.php" => 4,
        "$dir/bootstrap/app.php" => 4, "$dir/bootstrap/cache/frontend.sha256" => 4,
        "$dir/config" => 5, "$dir/config/theme" => 5,
        "$dir/bootstrap/cache" => 7, "$dir/bootstrap/cache/config.php" => 4,
        "$shared/.env" => 4, "$shared/config/v2board.php" => 6,
        "$shared/config" => 7, "$shared/config/theme" => 7,
        "$shared/storage/logs" => 7, "$shared/storage/framework/cache" => 7,
        "$shared/storage/framework/sessions" => 7, "$dir/public/theme/$theme/dashboard.blade.php" => 4,
    ];
    foreach (glob("$dir/bootstrap/cache/*.php") as $path) $paths[$path] = 4;
    foreach (glob("$shared/config/theme/*.php") as $path) $paths[$path] = 6;
    $checked = [];
    foreach ($paths as $path => $needed) {
        checkRelease(($needed & 1) ? is_dir($path) : is_file($path), "Missing runtime path: $path");
        checkRelease(!(fileperms($path) & 0002), "Unsafe permissions: $path");
        checkWorkerMode($path, $user, $needed);
        // Check both sides of links, including shared settings and custom themes.
        foreach ([$path, realpath($path)] as $location) {
            $parent = dirname($location);
            while (!isset($checked[$parent])) {
                checkWorkerMode($parent, $user, 1);
                $checked[$parent] = true;
                $parent = dirname($parent);
            }
        }
    }
}

function sharedLink(string $from, string $to): void
{
    checkRelease(file_exists($from), 'Missing shared ' . basename($from));
    if (is_link($to) && realpath($to) === realpath($from)) return;
    checkRelease(!file_exists($to) && !is_link($to), 'Refusing to overwrite ' . basename($to));
    checkRelease(symlink($from, $to), 'Cannot link shared file');
}

function linkState(string $dir, string $shared): void
{
    foreach (['.env', 'config/v2board.php'] as $path) sharedLink("$shared/$path", "$dir/$path");
    checkRelease(is_dir("$shared/storage"), 'Missing shared storage');
    if (!is_link("$dir/storage")) {
        // Keep the packaged directory, never delete an existing file or live state.
        checkRelease(!file_exists("$dir/storage.dist") && rename("$dir/storage", "$dir/storage.dist"),
            'Cannot retain storage template');
    }
    sharedLink("$shared/storage", "$dir/storage");
    foreach (['public/assets/admin/custom.css', 'public/theme/default/assets/custom.css',
              'public/theme/default/assets/custom.js', 'public/clients', 'public/favicon.ico', 'public/storage'] as $path) {
        if (file_exists("$shared/$path")) sharedLink("$shared/$path", "$dir/$path");
    }
    foreach (glob("$shared/public/theme/*", GLOB_ONLYDIR) as $theme) {
        if (basename($theme) !== 'default') sharedLink($theme, "$dir/public/theme/" . basename($theme));
    }
    // Laravel's config finder does not descend into a linked config/theme directory.
    foreach (glob("$dir/public/theme/*/config.json") as $definition) {
        $name = basename(dirname($definition));
        $path = "config/theme/$name.php";
        if (!file_exists("$shared/$path")) {
            $handle = fopen("$shared/$path", 'x');
            checkRelease($handle && fwrite($handle, "<?php return [];\n") !== false, 'Cannot initialize theme settings');
            fclose($handle);
        }
        sharedLink("$shared/$path", "$dir/$path");
    }
}

function keepOpenTabs(string $current, string $dir): void
{
    // Do not copy the other release's manifest, or replace a file from this release.
    foreach (['admin', 'shared', 'user', 'assets'] as $folder) {
        foreach (glob("$current/public/build/v2board/$folder/*") as $file) {
            $name = basename($file);
            if (!preg_match('/^[a-zA-Z0-9._-]+-[a-zA-Z0-9_-]{8,}\.(js|css)$/D', $name) ||
                is_link($file) || !is_file($file)) continue;
            $target = "$dir/public/build/v2board/$folder/$name";
            if (!file_exists($target) && !is_link($target)) {
                checkRelease(copy($file, $target), 'Cannot retain hashed assets');
            }
            // Older tabs still request these assets after the switch. They are
            // outside the new manifest, so compare them with the serving copy.
            checkRelease(is_file($target) && !is_link($target)
                && hash_file('sha256', $file) === hash_file('sha256', $target),
                'Conflicting asset retained for open tabs: ' . $name);
        }
    }
}

function activateRelease(string $dir, string $revision, string $pin): void
{
    $site = dirname($dir, 2);
    $current = "$site/current";
    checkRelease(PHP_OS_FAMILY !== 'Windows' && basename(dirname($dir)) === 'releases' &&
        basename($dir) === $revision && is_dir("$site/shared"), 'Use <site>/releases/<commit> and <site>/shared');
    checkRelease(is_link($current) || !file_exists($current), 'Never replace a live directory');
    checkRelease(realpath($current) !== $dir, 'Release already active');
    checkRelease(realpath("$dir/bootstrap/cache") === "$dir/bootstrap/cache", 'Use a per-release cache');
    $views = "$dir/bootstrap/cache/views";
    checkRelease(getenv('VIEW_COMPILED_PATH') === $views && is_dir($views) && realpath($views) === $views,
        'Expected this release to have VIEW_COMPILED_PATH set to ' . $views);
    linkState($dir, "$site/shared");
    if (is_link($current)) keepOpenTabs($current, $dir);
    checkRelease(chdir($dir), 'Cannot enter staged release');
    foreach (['config:clear', 'package:discover', 'config:cache'] as $task) {
        passthru(escapeshellarg(PHP_BINARY) . ' artisan ' . $task . ' --no-interaction --quiet', $status);
        checkRelease($status === 0, "Failed artisan $task");
    }
    $config = require "$dir/bootstrap/cache/config.php";
    $activeCache = "$current/bootstrap/cache/config.php";
    checkRelease(!is_link($current) || is_file($activeCache), 'Cannot verify the active operational timezone without its cache');
    $environment = file_get_contents("$site/shared/.env");
    checkRelease($environment !== false, 'Cannot read the shared installation settings');
    checkReleaseCalendar($environment, $config, is_file($activeCache) ? require $activeCache : null);
    $theme = $config['v2board']['frontend_theme'] ?? 'default';
    checkRelease(!empty($config['app']['key']) && is_file("$dir/public/theme/$theme/dashboard.blade.php"),
        'Missing application key or active theme');
    verifyRelease($dir, $revision, $pin);
    checkRelease(file_put_contents("$dir/bootstrap/cache/frontend.sha256", $pin) === 64, 'Cannot pin frontend');
    checkReleaseAccess($dir, "$site/shared", $config);
    $next = "$site/.current-" . bin2hex(random_bytes(6));
    checkRelease(symlink($dir, $next) && rename($next, $current), 'Cannot switch current release');
}

try {
    checkRelease(($argc === 5 || ($argc === 6 && $argv[1] !== 'verify'))
        && in_array($argv[1], ['verify', 'ready', 'activate'], true) &&
        preg_match('/^[a-f0-9]{40}$/D', $argv[3]) && preg_match('/^[a-f0-9]{64}$/D', $argv[4]),
        'Usage: php scripts/release.php verify|ready|activate DIRECTORY FULL_COMMIT RELEASE_SHA256 [root|p8-php85]');
    [, $action, $directory, $revision, $pin] = $argv;
    $dir = realpath($directory);
    checkRelease($dir && is_dir($dir) && $dir !== '/', 'Missing release directory');
    if ($action === 'activate') {
        $lock = fopen(dirname($dir, 2) . '/.activate.lock', 'c');
        checkRelease($lock && flock($lock, LOCK_EX | LOCK_NB), 'Another deployment is in progress');
    }
    verifyRelease($dir, $revision, $pin);
    if ($action === 'verify') checkCleanPackage($dir);
    else checkDependencies($dir, $revision, $argv[5] ?? 'root');
    if ($action === 'activate') activateRelease($dir, $revision, $pin);
    echo "$action OK $revision\n";
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}
