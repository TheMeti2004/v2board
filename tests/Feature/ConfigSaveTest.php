<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\Admin\ConfigController;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

class ConfigSaveTest extends TestCase
{
    private $root;
    private $original;

    protected function setUp(): void
    {
        parent::setUp();
        $this->root = sys_get_temp_dir() . '/settings-' . bin2hex(random_bytes(8));
        $this->original = base_path();
        mkdir($this->root . '/config', 0700, true);
        $this->app->setBasePath($this->root);
        config(['v2board' => null, 'cache.default' => 'array']);
        $this->app['router']->post('/_test/config', [ConfigController::class, 'save']);
    }

    protected function tearDown(): void
    {
        $this->app->setBasePath($this->original);
        (new \Illuminate\Filesystem\Filesystem())->deleteDirectory($this->root);
        parent::tearDown();
    }

    public function test_first_settings_save_creates_file_and_partial_save_preserves_previous_keys(): void
    {
        $file = config_path('v2board.php');
        $this->assertSame($this->root . '/config/v2board.php', $file);
        $this->assertFileDoesNotExist($file);
        Artisan::shouldReceive('call')->twice()->with('config:cache')->andReturn(0);
        $this->postJson('/_test/config', ['app_name' => 'Local sample'])->assertOk();
        $this->assertSame(['app_name' => 'Local sample'], require $file);
        config(['v2board' => require $file]);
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
}
