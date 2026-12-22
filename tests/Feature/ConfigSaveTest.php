<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\Admin\ConfigController;
use App\Http\Controllers\V1\Admin\ThemeController;
use App\Support\SettingsFile;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

class ConfigSaveTest extends TestCase
{
    private $root;
    private $original;
    private $cacheOverride;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = sys_get_temp_dir() . '/settings-' . bin2hex(random_bytes(8));
        $this->original = base_path();
        mkdir($this->root . '/config', 0700, true);
        mkdir($this->root . '/bootstrap/cache', 0700, true);
        $this->cacheOverride = $_SERVER['APP_CONFIG_CACHE'] ?? null;
        $_SERVER['APP_CONFIG_CACHE'] = $this->root . '/bootstrap/cache/config.php';
        $this->assertSame($_SERVER['APP_CONFIG_CACHE'], app()->getCachedConfigPath());
        $this->app->setBasePath($this->root);
        config(['v2board' => null, 'cache.default' => 'array']);
        $this->app['router']->post('/_test/config', [ConfigController::class, 'save']);
        $this->app['router']->get('/_test/config', [ConfigController::class, 'fetch']);
    }

    protected function tearDown(): void
    {
        if ($this->cacheOverride === null) unset($_SERVER['APP_CONFIG_CACHE']);
        else $_SERVER['APP_CONFIG_CACHE'] = $this->cacheOverride;
        $this->app->setBasePath($this->original);
        (new \Illuminate\Filesystem\Filesystem())->deleteDirectory($this->root);
        parent::tearDown();
    }

    private function cacheBuilds(int $times): void
    {
        Artisan::shouldReceive('call')->times($times)->with('config:cache')->andReturnUsing(function () {
            $values = [];
            if (is_file(config_path('v2board.php'))) $values['v2board'] = require config_path('v2board.php');
            if (is_file(config_path('theme/sample.php'))) $values['theme']['sample'] = require config_path('theme/sample.php');
            file_put_contents(app()->getCachedConfigPath(), '<?php return ' . var_export($values, true) . ';');
            return 0;
        });
    }

    public function test_first_settings_save_creates_file_and_partial_save_preserves_previous_keys(): void
    {
        $file = config_path('v2board.php');
        $this->assertSame($this->root . '/config/v2board.php', $file);
        $this->assertFileDoesNotExist($file);
        $this->cacheBuilds(2);
        $this->postJson('/_test/config', ['app_name' => 'Local sample'])->assertOk();
        $this->assertSame(['app_name' => 'Local sample'], require $file);
        // The current worker still has its original, stale configuration.
        $this->postJson('/_test/config', ['app_url' => 'https://example.test'])->assertOk();
        $this->assertSame(['app_name' => 'Local sample', 'app_url' => 'https://example.test'], require $file);
    }

    public function test_invalid_existing_settings_are_not_overwritten(): void
    {
        $file = config_path('v2board.php');
        $this->assertSame($this->root . '/config/v2board.php', $file);
        file_put_contents($file, '<?php return null;');
        Artisan::shouldReceive('call')->never();
        $this->postJson('/_test/config', ['app_name' => 'Sample'])->assertStatus(500);
        $this->assertSame('<?php return null;', file_get_contents($file));
    }

    public function test_theme_settings_accept_encoded_text_and_reject_file_inputs(): void
    {
        $theme = $this->root . '/public/theme/sample';
        mkdir($theme, 0700, true);
        file_put_contents("$theme/config.json", '{"configs":[{"field_name":"color"}]}');
        $this->app['router']->post('/_test/theme', [ThemeController::class, 'saveThemeConfig']);
        $file = new UploadedFile("$theme/config.json", 'settings.json', 'application/json', null, true);
        $this->post('/_test/theme', ['name' => 'sample', 'config' => $file], ['Accept' => 'application/json'])
            ->assertStatus(422)->assertJsonValidationErrors('config');
        $settings = config_path('theme/sample.php');
        $this->assertSame($this->root . '/config/theme/sample.php', $settings);
        $this->assertFileDoesNotExist($settings);
        $this->cacheBuilds(1);
        $this->postJson('/_test/theme', ['name' => 'sample', 'config' => base64_encode('{"color":"blue"}')])
            ->assertOk()->assertJsonPath('data.color', 'blue');
        $this->assertSame(['color' => 'blue'], require $settings);
    }

    public function test_combined_language_change_is_validated_against_disk_and_stale_changes_are_rejected(): void
    {
        config(['frontend.preferences.language' => true]);
        $this->cacheBuilds(3);
        $file = config_path('v2board.php');
        $initial = ['server_token' => 'private', 'panel_preferences' => [
            'display' => ['timeZone' => 'Asia/Tehran'],
            'user' => ['default' => 'fa-IR', 'enabled' => ['en-US', 'fa-IR']],
        ]];
        file_put_contents($file, '<?php return ' . var_export($initial, true) . ';');
        $read = fn () => $this->getJson('/_test/config?key=panel_preferences')
            ->assertOk()->assertDontSee('private')->json('data.panel_preferences');
        $before = $read();
        $version = $before['version'];
        $this->postJson('/_test/config', ['app_name' => 'Unrelated'])->assertOk();
        $this->assertSame($before, $read());
        $patch = ['version' => $version, 'user' => ['default' => 'ru-RU', 'enabled' => ['en-US', 'ru-RU']]];
        $this->postJson('/_test/config', ['panel_preferences' => $patch])->assertOk();
        $after = $read();
        $this->assertNotSame($version, $after['version']);
        $this->assertSame($patch['user']['enabled'], $after['user']['enabled']);
        $this->assertSame('ru-RU', $after['user']['default']);
        $stale = ['version' => $version, 'admin' => ['default' => 'zh-CN']];
        $this->postJson('/_test/config', ['panel_preferences' => $stale])->assertStatus(409);
        $this->assertSame($after, $read());
        $stale['version'] = $after['version'];
        $this->postJson('/_test/config', ['panel_preferences' => $stale])->assertOk();
        $disk = require $file;
        $this->assertSame('zh-CN', $disk['panel_preferences']['admin']['default']);
        $this->assertSame('ru-RU', $disk['panel_preferences']['user']['default']);
        $this->assertSame('Asia/Tehran', $disk['panel_preferences']['display']['timeZone']);
        $this->assertSame('Unrelated', $disk['app_name']);
        $this->assertSame('private', $disk['server_token']);
        $this->assertSame($disk, (require app()->getCachedConfigPath())['v2board']);
    }

    public function test_display_controls_are_independent_versioned_and_never_change_operational_time(): void
    {
        config(['frontend.preferences.language' => false, 'frontend.preferences.display' => true,
            'frontend.install_version' => null]);
        $this->cacheBuilds(3);
        $zone = config('app.timezone');
        $read = fn () => $this->getJson('/_test/config?key=panel_preferences')
            ->assertOk()->json('data.panel_preferences');
        $write = fn ($old, $values) => $this->postJson('/_test/config',
            ['panel_preferences' => ['version' => $old['version']] + $values]);
        $before = $read();
        $this->assertTrue($before['display']['preserveLegacy']);
        $write($before, ['user' => ['default' => 'ru-RU']])->assertStatus(422);
        foreach ([
            ['timeZone' => 'UTC+03:30'], ['timeZone' => 'Bad/Zone'], ['timeZone' => 'Etc/GMT+8'],
            ['operationalTimeZone' => 'UTC'], ['calendar' => 'persian'], ['dateFormat' => 'YDM'],
            ['hourCycle' => 'h24'], ['hourCycle' => 'h12'], ['timeZone' => null, 'hourCycle' => 'h12'],
        ] as $invalid) {
            $write($before, ['display' => $invalid])->assertStatus(422);
        }
        $this->assertSame($before, $read());
        $policy = ['timeZone' => 'America/New_York', 'dateFormat' => 'MDY', 'hourCycle' => 'h12'];
        $write($before, ['display' => $policy])->assertOk();
        $after = $read();
        $this->assertFalse($after['display']['preserveLegacy']);
        $this->assertSame($policy, (require config_path('v2board.php'))['panel_preferences']['display']);
        $write($before, ['display' => ['timeZone' => 'UTC']])->assertStatus(409);
        config(['frontend.preferences.language' => true]);
        $write($after, ['user' => ['default' => 'ru-RU'], 'display' => ['timeZone' => 'Asia/Tehran']])->assertOk();
        $this->assertSame('ru-RU', $read()['user']['default']);
        $this->assertSame('h12', $read()['display']['hourCycle']);
        $this->assertSame('Asia/Tehran', $read()['display']['timeZone']);
        $write($read(), ['display' => ['timeZone' => null]])->assertOk();
        $this->assertTrue($read()['display']['preserveLegacy']);
        config(['frontend.install_version' => '1']);
        $this->assertFalse($read()['display']['preserveLegacy']);
        $write($read(), ['display' => ['timeZone' => null]])->assertStatus(422);
        $this->assertSame($zone, $read()['operationalTimeZone']);
        $this->assertSame($zone, config('app.timezone'));
    }

    public function test_language_guard_rejects_disabled_keys_and_invalid_final_combinations_without_writes(): void
    {
        Artisan::shouldReceive('call')->never();
        config(['frontend.preferences.language' => false]);
        $this->getJson('/_test/config?key=panel_preferences')->assertForbidden();
        $this->postJson('/_test/config', ['panel_preferences' => []])->assertForbidden();
        config(['frontend.preferences.language' => true]);
        $version = $this->getJson('/_test/config?key=panel_preferences')->json('data.panel_preferences.version');
        foreach ([
            [], ['other' => ['default' => 'en-US']], ['display' => ['timeZone' => 'UTC']],
            ['user' => []], ['admin' => ['default' => 'fr-FR']], ['user' => ['enabled' => ['ru-RU']]],
            ['user' => ['enabled' => []]], ['admin' => ['enabled' => ['en-US', 'en-US']]],
            ['admin' => ['enabled' => ['en-US', 'zh-TW']]], ['user' => ['enabled' => ['en-US', null]]],
            ['admin' => ['enabled' => ['en-US'], 'default' => 'fa-IR']],
            ['user' => ['timeZone' => 'UTC']], ['admin' => ['enabled' => ['x' => 'en-US']]],
        ] as $invalid) {
            $this->postJson('/_test/config', ['panel_preferences' => ['version' => $version] + $invalid])
                ->assertStatus(422);
        }
        $this->postJson('/_test/config', ['panel_preferences' => ['admin' => ['default' => 'fa-IR']]])->assertStatus(422);
        $this->postJson('/_test/config', ['app_name' => 'Mixed',
            'panel_preferences' => ['version' => $version, 'user' => ['default' => 'fa-IR']]])->assertStatus(422);
        $this->assertFileDoesNotExist(config_path('v2board.php'));
    }

    public function test_cache_failure_or_invalid_output_restores_original_bytes_and_releases_lock(): void
    {
        $path = config_path('v2board.php');
        $cache = app()->getCachedConfigPath();
        $original = "<?php\n// Preserve formatting\nreturn ['app_name' => 'Original'];\n";
        $compiled = "<?php return ['v2board' => ['app_name' => 'Original']];";
        file_put_contents($path, $original);
        file_put_contents($cache, $compiled);
        $attempt = 0;
        Artisan::shouldReceive('call')->times(3)->with('config:cache')->andReturnUsing(function () use ($cache, &$attempt) {
            $stage = app()->getCachedConfigPath();
            $this->assertNotSame($cache, $stage);
            file_put_contents($stage, '<?php return [];');
            if (++$attempt === 1) throw new \RuntimeException('Simulated rebuild failure');
            return $attempt === 2 ? 1 : 0;
        });
        foreach ([1, 2, 3] as $i) {
            $this->postJson('/_test/config', ['app_name' => 'Draft'])->assertStatus(500);
            $this->assertSame($i, $attempt);
            $this->assertSame($cache, app()->getCachedConfigPath());
            $this->assertSame($original, file_get_contents($path));
            $this->assertSame($compiled, file_get_contents($cache));
            $this->assertSame([], glob($cache . '.*.tmp'));
            $this->assertSame('Original', SettingsFile::read($path)['app_name']);
        }
    }

    public function test_theme_rebuild_preserves_deployed_panel_modes_and_restores_worker_overrides(): void
    {
        mkdir(config_path('theme'));
        $cache = app()->getCachedConfigPath();
        $policy = ['admin' => 'new', 'user' => 'preview', 'install_version' => '1',
            'preferences' => ['language' => true, 'display' => false, 'account' => true]];
        file_put_contents($cache, '<?php return ' . var_export(['frontend' => $policy], true) . ';');
        $keys = array_flip(['ADMIN_UI', 'USER_UI', 'PANEL_LANGUAGE_ENABLED', 'PANEL_DISPLAY_TIME_ENABLED',
            'PANEL_ACCOUNT_PREFERENCES_ENABLED', 'APP_CONFIG_CACHE']);
        $before = array_intersect_key($_SERVER, $keys);
        $file = config_path('theme/sample.php');
        $attempt = 0;
        Artisan::shouldReceive('call')->twice()->with('config:cache')->andReturnUsing(function () use ($policy, $file, &$attempt) {
            $this->assertSame('new', $_SERVER['ADMIN_UI']);
            $this->assertSame('preview', $_SERVER['USER_UI']);
            $this->assertSame('true', $_SERVER['PANEL_LANGUAGE_ENABLED']);
            $this->assertSame('false', $_SERVER['PANEL_DISPLAY_TIME_ENABLED']);
            $this->assertSame('true', $_SERVER['PANEL_ACCOUNT_PREFERENCES_ENABLED']);
            if (++$attempt === 2) $policy['user'] = 'legacy';
            $data = ['theme' => ['sample' => require $file], 'frontend' => $policy];
            file_put_contents(app()->getCachedConfigPath(), '<?php return ' . var_export($data, true) . ';');
            return 0;
        });
        SettingsFile::update($file, fn () => ['accent' => 'blue']);
        $this->assertEquals($before, array_intersect_key($_SERVER, $keys));
        try {
            SettingsFile::update($file, fn () => ['accent' => 'green']);
            $this->fail('A changed UI must reject the staged cache.');
        } catch (\RuntimeException $e) {
            $this->assertSame('Configuration verification failed.', $e->getMessage());
        }
        $this->assertEquals($before, array_intersect_key($_SERVER, $keys));
        $this->assertSame($policy, (require $cache)['frontend']);
        $this->assertSame(['accent' => 'blue'], require $file);
    }

    public function test_failed_first_write_keeps_uncached_installation_uncached(): void
    {
        Artisan::shouldReceive('call')->once()->with('config:cache')->andReturn(1);
        $this->postJson('/_test/config', ['app_name' => 'Draft'])->assertStatus(500);
        $this->assertFileDoesNotExist(config_path('v2board.php'));
        $this->assertFileDoesNotExist(app()->getCachedConfigPath());
    }

    public function test_shared_settings_survive_publication_and_rollback_without_detaching_release_links(): void
    {
        mkdir($this->root . '/shared/config/theme', 0700, true);
        mkdir(config_path('theme'));
        $this->cacheBuilds(2);
        foreach (['v2board.php', 'theme/sample.php'] as $name) {
            $shared = $this->root . '/shared/config/' . $name;
            file_put_contents($shared, '<?php return [];');
            chmod($shared, 0640);
            $link = config_path($name);
            symlink($shared, $link);
            SettingsFile::update($link, fn () => ['saved' => true]);
            $this->assertSame($shared, readlink($link));
            $this->assertSame(['saved' => true], require $shared);
            $this->assertSame(0640, fileperms($shared) & 0777);
        }
        Artisan::shouldReceive('call')->once()->with('config:cache')->andReturn(1);
        $before = file_get_contents($shared);
        try {
            SettingsFile::update($link, fn () => ['saved' => false]);
            $this->fail('A failed cache build must reject the change.');
        } catch (\RuntimeException $error) {
            $this->assertSame('Configuration rebuild failed.', $error->getMessage());
        }
        $this->assertSame($shared, readlink($link));
        $this->assertSame($before, file_get_contents($shared));
    }

    public function test_both_writers_keep_the_same_lock_through_cache_publication_and_preserve_file_modes(): void
    {
        $site = config_path('v2board.php');
        $cache = app()->getCachedConfigPath();
        mkdir(config_path('theme'));
        $theme = config_path('theme/sample.php');
        foreach ([$site, $cache, $theme] as $path) {
            file_put_contents($path, "<?php return [];");
            chmod($path, 0600);
        }
        $assertLocked = function () use ($cache) {
            $other = fopen(dirname($cache) . '/.settings.lock', 'c');
            try {
                $this->assertFalse(flock($other, LOCK_EX | LOCK_NB));
            } finally {
                fclose($other);
            }
        };
        Artisan::shouldReceive('call')->twice()->with('config:cache')->andReturnUsing(
            function () use ($assertLocked, $site, $theme) {
                $assertLocked();
                $built = ['v2board' => (require $site), 'theme' => ['sample' => (require $theme)]];
                file_put_contents(app()->getCachedConfigPath(), '<?php return ' . var_export($built, true) . ';');
                return 0;
            }
        );
        foreach ([$site, $theme] as $path) {
            SettingsFile::update($path, function (array $current) use ($assertLocked) {
                $assertLocked();
                return $current + ['changed' => true];
            });
        }
        $this->assertSame(['v2board' => ['changed' => true], 'theme' => ['sample' => ['changed' => true]]], require $cache);
        foreach ([$site, $theme, $cache] as $path) {
            $this->assertSame(0600, fileperms($path) & 0777);
        }
    }
}
