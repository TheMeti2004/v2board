<?php

namespace App\Support;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;

class SettingsFile
{
    /** Refresh only the changed PHP file and the compiled Laravel settings. */
    public static function save(string $path, array $settings): void
    {
        $contents = "<?php\nreturn " . var_export($settings, true) . ";\n";
        if (File::put($path, $contents, true) !== strlen($contents)) {
            abort(500, '修改失败');
        }
        // A global OPcache reset is deferred until the request ends. The cache
        // rebuild below must see the new values in this same request.
        self::refresh($path);
        if (Artisan::call('config:cache') !== 0) abort(500, '缓存清除失败');
        self::refresh(app()->getCachedConfigPath());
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
