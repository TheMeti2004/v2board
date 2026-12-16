<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class TestEnvironmentTest extends TestCase
{
    public function test_phpunit_uses_private_caches_and_in_memory_data(): void
    {
        $this->assertTrue($this->app->environment('testing'));
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        $this->assertEmpty(config('database.connections.sqlite.url'));
        $this->assertSame('', DB::selectOne('PRAGMA database_list')->file);
        $this->assertSame('array', config('cache.default'));
        $this->assertSame('array', config('mail.default'));
        $this->assertSame('array', config('session.driver'));
        $this->assertSame('sync', config('queue.default'));

        $directory = config('view.compiled');
        $this->assertStringStartsWith(sys_get_temp_dir() . '/v2board-phpunit-', $directory);
        foreach (['Config', 'Events', 'Services', 'Packages', 'Routes'] as $name) {
            $path = $this->app->{"getCached{$name}Path"}();
            $this->assertSame($directory . '/' . strtolower($name) . '.php', $path);
        }
        $this->assertFileExists($this->app->getCachedConfigPath());
        $this->assertFileExists($this->app->getCachedEventsPath());
    }
}
