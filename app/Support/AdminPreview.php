<?php

namespace App\Support;

class AdminPreview
{
    // Only the explicit preview is available until the full admin app is ready.
    public static function assets(): ?array
    {
        if (!app()->environment('local', 'testing') ||
            config('frontend.admin') !== 'preview' ||
            request()->query('ui') !== 'preview') {
            return null;
        }

        return self::manifest(public_path('build/v2board'));
    }

    public static function manifest(string $base): ?array
    {
        $manifest = json_decode((string) @file_get_contents($base . '/manifest.json'), true);
        $key = 'src/admin/main.tsx';
        if (!is_array($manifest) || empty($manifest[$key]['isEntry']) || empty($manifest[$key]['css'])) {
            return null;
        }

        $css = [];
        $pending = [$key];
        $seen = [];
        while ($pending) {
            $id = array_pop($pending);
            if (!is_string($id)) return null;
            if (isset($seen[$id])) continue;
            $seen[$id] = true;
            $chunk = $manifest[$id] ?? null;
            if (!is_array($chunk) || !is_array($chunk['imports'] ?? []) || !is_array($chunk['css'] ?? [])) {
                return null;
            }
            $file = $chunk['file'] ?? null;
            $prefix = $id === $key ? 'admin' : 'shared';
            if (!is_string($file) || !preg_match("~^$prefix/[a-zA-Z0-9._-]+\.js$~D", $file) ||
                !is_file("$base/$file")) {
                return null;
            }
            foreach ($chunk['css'] ?? [] as $sheet) {
                if (!is_string($sheet) || !preg_match('~^assets/[a-zA-Z0-9._-]+\.css$~D', $sheet) ||
                    !is_file("$base/$sheet")) {
                    return null;
                }
                $css[] = '/build/v2board/' . $sheet;
            }
            $pending = array_merge($pending, $chunk['imports'] ?? []);
        }

        return [
            'entry' => '/build/v2board/' . $manifest[$key]['file'],
            'css' => array_values(array_unique($css)),
        ];
    }
}
