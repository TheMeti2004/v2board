<?php
// CLI only, mounted under /checks in the disposable release trial.
use App\Support\FrontendPreview;
use App\Support\PanelPreferences;
use Illuminate\Support\Facades\DB;

function requirePanelTrial(bool $ok): void
{
    if (!$ok) throw new RuntimeException('Invalid panel rehearsal state');
}

try {
    requirePanelTrial(PHP_SAPI === 'cli' && getcwd() === '/site' && getenv('TRIAL_PANELS') === '1'
        && getenv('TRIAL_P12') === '1' && getenv('APP_ENV') === 'testing');
    chdir('/site/current');
    require 'vendor/autoload.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    require '/tool/guard.php';
    assertTestStack();
    requirePanelTrial(isReleaseFixture() && $app->configurationIsCached());
    $read = static fn ($path) => json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
    $release = $read('release.json');
    requirePanelTrial($release['revision'] === basename(getcwd()) &&
        hash_file('sha256', 'release.json') === trim(file_get_contents('bootstrap/cache/frontend.sha256')));
    $hashes = $release['files'] + $release['source'];
    $base = 'public/build/v2board/';
    $manifest = $read($base . 'manifest.json');
    $assets = $report = [];
    foreach (['admin' => 'public/assets/admin/', 'user' => 'public/theme/default/assets/'] as $panel => $legacy) {
        $entry = $manifest["src/$panel/main.tsx"];
        $groups = [
            'entry' => [$base . $entry['file']],
            'css' => array_map(fn ($path) => $base . $path, $entry['css']),
            'shared' => [],
            'legacy' => [$legacy . 'umi.js', $legacy . 'vendors.async.js', $legacy . 'components.async.js'],
        ];
        $pending = $entry['imports'] ?? [];
        $seen = [];
        while ($pending) {
            $id = array_pop($pending);
            if (isset($seen[$id])) continue;
            $seen[$id] = true;
            $chunk = $manifest[$id];
            $groups['shared'][] = $base . $chunk['file'];
            foreach ($chunk['css'] ?? [] as $sheet) $groups['shared'][] = $base . $sheet;
            array_push($pending, ...($chunk['imports'] ?? []));
        }
        foreach ($groups as $kind => $paths) {
            requirePanelTrial(count($paths) > 0);
            $assets["$panel-$kind"] = $paths[0];
            $ok = true;
            foreach ($paths as $path) {
                requirePanelTrial(isset($hashes[$path]));
                if (!is_file($path) || hash_file('sha256', $path) !== $hashes[$path]) $ok = false;
            }
            $report[$panel]['files'][$kind] = $ok;
        }
        $report[$panel]['mode'] = config("frontend.$panel");
        $report[$panel]['verified'] = FrontendPreview::released(getcwd(), $panel) !== null;
    }

    $action = $argv[1] ?? 'inspect';
    if ($action === 'inspect') {
        // Never emit paths, login material, settings files, orders or account details.
        $policy = PanelPreferences::forPanel('user');
        $ledger = [];
        foreach (['v2_user_preference','v2_order','v2_user'] as $name) {
            $ledger[$name] = DB::table($name)->orderBy($name === 'v2_user_preference' ? 'user_id' : 'id')->get();
        }
        echo json_encode(['panels' => $report, 'features' => $policy['features'], 'enabled' => $policy['enabled'],
            'clock' => $policy['operationalTimeZone'], 'ledger' => hash('sha256', serialize($ledger))], JSON_THROW_ON_ERROR);
        exit;
    }

    // Only the active disposable candidate may be faulted. Preserve the original
    // outside the web root and verify it against the release before restoring.
    requirePanelTrial(getcwd() === '/site/releases/' . getenv('CANDIDATE') && isset($assets[$argv[2] ?? '']));
    $path = $assets[$argv[2]];
    $backup = '/tmp/panel-' . hash('sha256', $path);
    requirePanelTrial(realpath($path) === getcwd() . '/' . $path && is_file($path));
    if ($action === 'damage') {
        requirePanelTrial(!file_exists($backup) && hash_file('sha256', $path) === $hashes[$path]);
        requirePanelTrial(copy($path, $backup) && file_put_contents($path, '/* damaged test fixture */') > 0);
    } elseif ($action === 'restore') {
        requirePanelTrial(is_file($backup) && hash_file('sha256', $backup) === $hashes[$path]);
        requirePanelTrial(copy($backup, $path) && hash_file('sha256', $path) === $hashes[$path] && unlink($backup));
    } else throw new RuntimeException();
} catch (Throwable $e) {
    fwrite(STDERR, 'Panel fixture error at ' . basename($e->getFile()) . ':' . $e->getLine() . PHP_EOL);
    exit(1);
}
