<?php

namespace Tests\Feature;

use App\Support\FrontendPreview;
use Tests\TestCase;

class AdminPreviewTest extends TestCase
{
    public function testPreviewIsOptInAndNotAvailableInProduction()
    {
        request()->query->set('ui', 'preview');
        foreach (['legacy', 'new', 'unknown'] as $setting) {
            config(['frontend.admin' => $setting]);
            $this->assertNull(FrontendPreview::assets('admin'));
        }
        config(['frontend.admin' => 'preview']);
        request()->query->remove('ui');
        $this->assertNull(FrontendPreview::assets('admin'));
        request()->query->set('ui', 'preview');
        $this->app->instance('env', 'production');
        $this->assertNull(FrontendPreview::assets('admin'));
    }

    public function testUserPreviewIsIndependentAndRestricted()
    {
        request()->query->set('ui', 'preview');
        config(['frontend.admin' => 'preview', 'frontend.user' => 'legacy']);
        $this->assertNull(FrontendPreview::assets('user'));
        config(['frontend.user' => 'preview']);
        request()->query->remove('ui');
        $this->assertNull(FrontendPreview::assets('user'));
        request()->query->set('ui', 'preview');
        $this->app->instance('env', 'production');
        $this->assertNull(FrontendPreview::assets('user'));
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
            $this->assertNull(FrontendPreview::manifest($base, 'admin'));
            file_put_contents("$base/manifest.json", '{');
            $this->assertNull(FrontendPreview::manifest($base, 'admin'));
            file_put_contents("$base/manifest.json", json_encode($manifest));
            foreach ($files as $file) {
                $this->assertNull(FrontendPreview::manifest($base, 'admin'));
                mkdir($base . '/' . dirname($file));
                file_put_contents("$base/$file", '/* test */');
            }
            $this->assertSame([
                'entry' => '/build/v2board/admin/entry.js', 'css' => ['/build/v2board/assets/entry.css'],
            ], FrontendPreview::manifest($base, 'admin'));
            $manifest['client']['file'] = 'shared/../admin/entry.js';
            file_put_contents("$base/manifest.json", json_encode($manifest));
            $this->assertNull(FrontendPreview::manifest($base, 'admin'));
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
