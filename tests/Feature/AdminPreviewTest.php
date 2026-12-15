<?php

namespace Tests\Feature;

use App\Support\AdminPreview;
use Tests\TestCase;

class AdminPreviewTest extends TestCase
{
    public function testPreviewIsOptInAndNotAvailableInProduction()
    {
        request()->query->set('ui', 'preview');
        foreach (['legacy', 'new', 'unknown'] as $setting) {
            config(['frontend.admin' => $setting]);
            $this->assertNull(AdminPreview::assets());
        }
        config(['frontend.admin' => 'preview']);
        request()->query->remove('ui');
        $this->assertNull(AdminPreview::assets());
        request()->query->set('ui', 'preview');
        $this->app->instance('env', 'production');
        $this->assertNull(AdminPreview::assets());
    }

    public function testIncompleteBuildFallsBackToLegacy()
    {
        $base = sys_get_temp_dir() . '/frontend-' . bin2hex(random_bytes(6));
        $files = ['admin/entry.js', 'shared/client.js', 'assets/entry.css'];
        $manifest = [
            'src/admin/main.tsx' => ['isEntry' => true, 'file' => $files[0],
                'imports' => ['client'], 'css' => [$files[2]]],
            'client' => ['file' => $files[1]],
        ];
        try {
            mkdir($base);
            $this->assertNull(AdminPreview::manifest($base));
            file_put_contents("$base/manifest.json", '{');
            $this->assertNull(AdminPreview::manifest($base));
            file_put_contents("$base/manifest.json", json_encode($manifest));
            foreach ($files as $file) {
                $this->assertNull(AdminPreview::manifest($base));
                mkdir($base . '/' . dirname($file));
                file_put_contents("$base/$file", '/* test */');
            }
            $this->assertSame([
                'entry' => '/build/v2board/admin/entry.js', 'css' => ['/build/v2board/assets/entry.css'],
            ], AdminPreview::manifest($base));
            $manifest['client']['file'] = 'shared/../admin/entry.js';
            file_put_contents("$base/manifest.json", json_encode($manifest));
            $this->assertNull(AdminPreview::manifest($base));
        } finally {
            foreach ($files as $file) {
                if (is_file("$base/$file")) unlink("$base/$file");
                if (is_dir($base . '/' . dirname($file))) rmdir($base . '/' . dirname($file));
            }
            if (is_file("$base/manifest.json")) unlink("$base/manifest.json");
            rmdir($base);
        }
    }
}
