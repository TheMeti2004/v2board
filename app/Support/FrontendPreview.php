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
        if (!in_array($panel, ['admin', 'user'], true) || request()->query('ui') === 'legacy') {
            return null;
        }
        if (self::requested($panel)) {
            // A packaged preview has the same integrity requirements as the new entry.
            if (is_file(base_path('release.json')) || is_file(base_path('bootstrap/cache/frontend.sha256'))) {
                return self::released(base_path(), $panel);
            }
            return self::manifest(public_path('build/v2board'), $panel);
        }
        if (config('frontend.' . $panel) !== 'new') return null;
        return self::released(base_path(), $panel);
    }

    // The deploy command writes this digest only after verifying the complete release.
    // Check the requested entry graph again so damage to one panel stays isolated.
    private static function inventory(string $root): ?array
    {
        $pin = trim((string) @file_get_contents($root . '/bootstrap/cache/frontend.sha256'));
        $json = @file_get_contents($root . '/release.json');
        if (!$json || !hash_equals(hash('sha256', $json), $pin)) return null;
        $release = json_decode($json, true);
        return ($release['format'] ?? null) === 1 ? $release : null;
    }

    // Let the browser verify the original bundles without rehashing several MB
    // on every HTML request. Unpackaged checkouts have no trusted hashes.
    public static function legacyIntegrity(string $root, string $panel): array
    {
        if (!in_array($panel, ['user', 'admin'], true)) return [];
        $source = self::inventory($root)['source'] ?? null;
        if (!is_array($source)) return [];
        $base = $panel === 'admin' ? '/assets/admin/' : '/theme/default/assets/';
        $integrity = [];
        foreach (['vendors.async.js', 'components.async.js', 'umi.js'] as $name) {
            $digest = $source['public' . $base . $name] ?? null;
            if (is_string($digest) && preg_match('/^[a-f0-9]{64}$/D', $digest)) {
                $integrity[$base . $name] = 'sha256-' . base64_encode(hex2bin($digest));
            }
        }
        return $integrity;
    }

    public static function released(string $root, string $panel): ?array
    {
        $files = self::inventory($root)['files'] ?? null;
        if (!is_array($files)) return null;
        $base = $root . '/public/build/v2board';
        return self::manifest($base, $panel, $files);
    }

    public static function manifest(string $base, string $panel, ?array $hashes = null): ?array
    {
        if (!in_array($panel, ['admin', 'user'], true)) return null;
        $raw = @file_get_contents($base . '/manifest.json');
        if (!$raw || ($hashes !== null &&
            ($hashes['public/build/v2board/manifest.json'] ?? null) !== hash('sha256', $raw))) {
            return null;
        }
        $manifest = json_decode($raw, true);
        $valid = static function (string $file) use ($base, $hashes): bool {
            return is_file("$base/$file") && is_readable("$base/$file") && @filesize("$base/$file") > 0 && ($hashes === null ||
                ($hashes["public/build/v2board/$file"] ?? null) === @hash_file('sha256', "$base/$file"));
        };
        $key = "src/$panel/main.tsx";
        if (!is_array($manifest) || ($manifest[$key]['isEntry'] ?? null) !== true || empty($manifest[$key]['css'])) {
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
                !$valid($file)) {
                return null;
            }
            foreach ($chunk['css'] ?? [] as $sheet) {
                if (!is_string($sheet) || !preg_match('~^assets/[a-zA-Z0-9._-]+\.css$~D', $sheet) ||
                    !$valid($sheet)) {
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
