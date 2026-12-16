<?php

namespace App\Support;

class FrontendPreview
{
    public static function requested(string $panel): bool
    {
        return in_array($panel, ['admin', 'user'], true) && app()->environment('local', 'testing') &&
            config('frontend.' . $panel) === 'preview' && request()->query('ui') === 'preview';
    }

    public static function assets(string $panel): ?array
    {
        if (!self::requested($panel)) return null;
        return self::manifest(public_path('build/v2board'), $panel);
    }

    public static function manifest(string $base, string $panel): ?array
    {
        $manifest = json_decode((string) @file_get_contents($base . '/manifest.json'), true);
        if (!in_array($panel, ['admin', 'user'], true)) return null;
        $key = "src/$panel/main.tsx";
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
            $prefix = $id === $key ? $panel : 'shared';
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
