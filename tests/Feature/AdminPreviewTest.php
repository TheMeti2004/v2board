<?php

namespace Tests\Feature;

use App\Support\FrontendPreview;
use Tests\TestCase;

class AdminPreviewTest extends TestCase
{
    public function testPreviewIsOptInAndNotAvailableInProduction()
    {
        request()->query->set('ui', 'preview');
        foreach (['legacy', 'unknown'] as $setting) {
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

    public function testNewModeRequiresAnActivatedBuildAndRespectsPerPanelRollback(): void
    {
        $root = sys_get_temp_dir() . '/release-' . bin2hex(random_bytes(6));
        $base = "$root/public/build/v2board";
        $before = base_path();
        $this->app->instance('env', 'production');
        try {
            $files = $manifest = [];
            mkdir("$root/bootstrap/cache", 0755, true);
            foreach (['shared', 'assets', 'admin', 'user'] as $name) mkdir("$base/$name", 0755, true);
            foreach (['admin', 'user'] as $panel) {
                $manifest["src/$panel/main.tsx"] = ['isEntry' => true, 'file' => "$panel/main.js",
                    'imports' => ['common'], 'css' => ["assets/$panel.css"]];
                file_put_contents("$base/$panel/main.js", $panel);
                file_put_contents("$base/assets/$panel.css", $panel);
            }
            $manifest['common'] = ['file' => 'shared/common.js'];
            file_put_contents("$base/shared/common.js", 'common');
            file_put_contents("$base/manifest.json", json_encode($manifest));
            foreach (array_merge(glob("$base/*/*"), ["$base/manifest.json"]) as $file) {
                $files[substr($file, strlen($root) + 1)] = hash_file('sha256', $file);
            }
            $json = json_encode(['format' => 1, 'files' => $files, 'source' => [
                'public/assets/admin/umi.js' => hash('sha256', 'original'),
                'public/theme/default/assets/umi.js' => 'invalid',
            ]]);
            file_put_contents("$root/release.json", $json);
            $this->app->setBasePath($root);
            config(['frontend.admin' => 'new', 'frontend.user' => 'legacy']);
            $this->assertNull(FrontendPreview::assets('admin'));
            $this->assertSame([], FrontendPreview::legacyIntegrity($root, 'admin'));
            file_put_contents("$root/bootstrap/cache/frontend.sha256", hash('sha256', $json));
            $this->assertSame(['/assets/admin/umi.js' => 'sha256-' . base64_encode(hash('sha256', 'original', true))],
                FrontendPreview::legacyIntegrity($root, 'admin'));
            $this->assertSame([], FrontendPreview::legacyIntegrity($root, 'user'));
            $this->assertNotNull(FrontendPreview::assets('admin'));
            $this->assertNull(FrontendPreview::assets('user'));
            config(['frontend.user' => 'new']);
            request()->query->set('ui', 'legacy');
            $this->assertNull(FrontendPreview::assets('admin'));
            $this->assertNull(FrontendPreview::assets('user'));
            request()->query->remove('ui');
            file_put_contents("$base/admin/main.js", 'wrong');
            $this->assertNull(FrontendPreview::assets('admin'));
            $this->assertNotNull(FrontendPreview::assets('user'));
            $this->app->instance('env', 'testing');
            config(['frontend.admin' => 'preview']);
            request()->query->set('ui', 'preview');
            $this->assertNull(FrontendPreview::assets('admin'));
            file_put_contents("$base/admin/main.js", 'admin');
            $this->assertNotNull(FrontendPreview::assets('admin'));
            file_put_contents("$base/assets/admin.css", 'wrong');
            $this->assertNull(FrontendPreview::assets('admin'));
            $this->assertNotNull(FrontendPreview::assets('user'));
            file_put_contents("$base/assets/admin.css", 'admin');
            file_put_contents("$base/shared/common.js", 'wrong');
            $this->assertNull(FrontendPreview::assets('user'));
            file_put_contents("$base/shared/common.js", 'common');
            file_put_contents("$base/manifest.json", json_encode($manifest) . ' ');
            $this->assertNull(FrontendPreview::assets('user'));
            file_put_contents("$base/manifest.json", json_encode($manifest));
            file_put_contents("$root/release.json", $json . ' ');
            $this->assertNull(FrontendPreview::assets('user'));
        } finally {
            $this->app->setBasePath($before);
            (new \Illuminate\Filesystem\Filesystem())->deleteDirectory($root);
        }
    }
}
