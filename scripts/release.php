<?php
// Linux CLI. Run the verifier from a trusted checkout outside the incoming tree.
use App\Support\FrontendPreview;

if (PHP_SAPI !== 'cli') exit(1);
require_once dirname(__DIR__) . '/app/Support/FrontendPreview.php';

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
            if (!file_exists($target)) checkRelease(copy($file, $target), 'Cannot retain hashed assets');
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
    checkRelease(is_file("$dir/vendor/autoload.php"), 'Install Composer dependencies before activation');
    linkState($dir, "$site/shared");
    if (is_link($current)) keepOpenTabs($current, $dir);
    checkRelease(chdir($dir), 'Cannot enter staged release');
    foreach (['config:clear', 'package:discover', 'config:cache'] as $task) {
        passthru(escapeshellarg(PHP_BINARY) . ' artisan ' . $task . ' --no-interaction --quiet', $status);
        checkRelease($status === 0, "Failed artisan $task");
    }
    $config = require "$dir/bootstrap/cache/config.php";
    $theme = $config['v2board']['frontend_theme'] ?? 'default';
    checkRelease(!empty($config['app']['key']) && is_file("$dir/public/theme/$theme/dashboard.blade.php"),
        'Missing application key or active theme');
    verifyRelease($dir, $revision, $pin);
    checkRelease(file_put_contents("$dir/bootstrap/cache/frontend.sha256", $pin) === 64, 'Cannot pin frontend');
    $next = "$site/.current-" . bin2hex(random_bytes(6));
    checkRelease(symlink($dir, $next) && rename($next, $current), 'Cannot switch current release');
}

try {
    checkRelease($argc === 5 && in_array($argv[1], ['verify', 'activate'], true) &&
        preg_match('/^[a-f0-9]{40}$/D', $argv[3]) && preg_match('/^[a-f0-9]{64}$/D', $argv[4]),
        'Usage: php scripts/release.php verify|activate DIRECTORY FULL_COMMIT RELEASE_SHA256');
    [, $action, $directory, $revision, $pin] = $argv;
    $dir = realpath($directory);
    checkRelease($dir && is_dir($dir) && $dir !== '/', 'Missing release directory');
    if ($action === 'activate') {
        $lock = fopen(dirname($dir, 2) . '/.activate.lock', 'c');
        checkRelease($lock && flock($lock, LOCK_EX | LOCK_NB), 'Another deployment is in progress');
    }
    verifyRelease($dir, $revision, $pin);
    if ($action === 'activate') activateRelease($dir, $revision, $pin);
    echo "$action OK $revision\n";
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}
