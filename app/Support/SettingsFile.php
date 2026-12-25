<?php

namespace App\Support;

use Closure;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use RuntimeException;
use Throwable;

final class SettingsFile
{
    /** Site and theme settings feed the same Laravel cache. Lock both writers together. */
    public static function update(string $path, Closure $merge): array
    {
        return self::locked(LOCK_EX, function () use ($path, $merge) {
            clearstatcache(true, $path);
            $previous = is_file($path) ? File::get($path) : null;
            $current = self::load($path);
            $next = $merge($current);
            if ($next === $current) return $current;

            $contents = "<?php\nreturn " . var_export($next, true) . ";\n";
            self::replace($path, $contents);
            try {
                self::rebuild($path, $next);
            } catch (Throwable $failure) {
                if ($previous === null) {
                    if (!unlink($path)) throw new RuntimeException('Could not roll back settings.', 0, $failure);
                    self::refresh($path);
                } else {
                    self::replace($path, $previous);
                }
                throw $failure;
            }
            return $next;
        });
    }

    public static function read(string $path): array
    {
        return self::locked(LOCK_SH, fn () => self::load($path));
    }

    private static function locked(int $mode, Closure $action): array
    {
        // Active and draining releases can share settings but have separate config caches.
        $directory = is_link(config_path('v2board.php'))
            ? storage_path('framework/cache') : dirname(app()->getCachedConfigPath());
        File::ensureDirectoryExists($directory);
        $lock = fopen($directory . '/.settings.lock', 'c');
        if (!$lock) throw new RuntimeException('Cannot open settings lock.');
        try {
            if (!flock($lock, $mode)) throw new RuntimeException('Cannot lock settings.');
            return $action();
        } finally {
            fclose($lock);
        }
    }

    private static function load(string $path): array
    {
        self::refresh($path);
        if (!is_file($path)) return [];
        $value = require $path;
        if (!is_array($value)) abort(500, __('Invalid V2Board configuration'));
        return $value;
    }

    private static function replace(string $path, string $contents): void
    {
        // Rename beside the actual shared file. Renaming over a release's symlink
        // would detach this release and leave the next one with stale settings.
        $entry = $path;
        if (is_link($entry)) {
            $path = realpath($entry);
            if ($path === false || !is_file($path)) throw new RuntimeException('Missing shared settings file.');
        }
        // A non-PHP suffix keeps temporary files out of Laravel's config scan.
        $temp = $path . '.' . bin2hex(random_bytes(12)) . '.tmp';
        try {
            if (file_put_contents($temp, $contents) !== strlen($contents) || File::get($temp) !== $contents) {
                throw new RuntimeException('Could not publish settings.');
            }
            self::publish($temp, $path);
            if ($entry !== $path) self::refresh($entry);
        } finally {
            if (is_file($temp)) unlink($temp);
        }
    }

    private static function rebuild(string $path, array $expected): void
    {
        // config:cache first clears its target. Build elsewhere so even a failed
        // rebuild never clears or partially overwrites the last working cache.
        $cache = app()->getCachedConfigPath();
        $stage = $cache . '.' . bin2hex(random_bytes(12)) . '.tmp';
        // A theme initialization or a site settings save is not a deployment.
        // Use the published selectors even if FPM started with different defaults.
        // A deliberate artisan config:cache outside this writer still changes them.
        $overrides = ['APP_CONFIG_CACHE' => $stage];
        $frontend = is_file($cache) ? ((require $cache)['frontend'] ?? null) : null;
        if (is_array($frontend)) {
            $overrides += [
                'ADMIN_UI' => $frontend['admin'],
                'USER_UI' => $frontend['user'],
                'PANEL_LANGUAGE_ENABLED' => $frontend['preferences']['language'] ? 'true' : 'false',
                'PANEL_DISPLAY_TIME_ENABLED' => $frontend['preferences']['display'] ? 'true' : 'false',
                'PANEL_ACCOUNT_PREFERENCES_ENABLED' => $frontend['preferences']['account'] ? 'true' : 'false',
            ];
        }
        $original = array_intersect_key($_SERVER, $overrides);
        $_SERVER = $overrides + $_SERVER;
        try {
            if (app()->getCachedConfigPath() !== $stage || Artisan::call('config:cache') !== 0 || !is_file($stage)) {
                throw new RuntimeException('Configuration rebuild failed.');
            }
            $compiled = require $stage;
            $value = $path === config_path('v2board.php') ? ($compiled['v2board'] ?? null)
                : ($compiled['theme'][basename($path, '.php')] ?? null);
            if ($value !== $expected || ($frontend !== null && ($compiled['frontend'] ?? null) !== $frontend)) {
                throw new RuntimeException('Configuration verification failed.');
            }
            self::publish($stage, $cache);
        } finally {
            $_SERVER = $original + array_diff_key($_SERVER, $overrides);
            if (is_file($stage)) unlink($stage);
        }
    }

    private static function publish(string $temp, string $path): void
    {
        // Atomic replacement must not broaden read access to existing settings.
        if (is_file($path)) {
            $permissions = fileperms($path) & 0777;
            if ((fileperms($temp) & 0777) !== $permissions && !chmod($temp, $permissions)) {
                throw new RuntimeException('Unable to preserve settings permissions.');
            }
        }
        if (!rename($temp, $path)) throw new RuntimeException('Unable to replace settings.');
        self::refresh($path);
    }

    private static function refresh(string $path): void
    {
        clearstatcache(true, $path);
        if (function_exists('opcache_invalidate') && function_exists('opcache_is_script_cached') &&
            opcache_is_script_cached($path)) {
            opcache_invalidate($path, true);
        }
    }
}
