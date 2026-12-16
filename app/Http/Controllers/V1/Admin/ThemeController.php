<?php

namespace App\Http\Controllers\V1\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Support\SettingsFile;
use Illuminate\Support\Facades\File;

class ThemeController extends Controller
{
    private $themes;
    private $path;

    public function __construct()
    {
        $this->path = $path = public_path('theme/');
        $this->themes = array_map(function ($item) use ($path) {
            return str_replace($path, '', $item);
        }, glob($path . '*'));
    }

    public function getThemes()
    {
        $themeConfigs = [];
        foreach ($this->themes as $theme) {
            $themeConfigFile = $this->path . "{$theme}/config.json";
            if (!File::exists($themeConfigFile)) continue;
            $themeConfig = json_decode(File::get($themeConfigFile), true);
            if (!isset($themeConfig['configs']) || !is_array($themeConfig)) continue;
            $themeConfigs[$theme] = $themeConfig;
        }
        return response([
            'data' => [
                'themes' => $themeConfigs,
                'active' => config('v2board.frontend_theme', 'default')
            ]
        ]);
    }

    public function getThemeConfig(Request $request)
    {
        $payload = $request->validate([
            'name' => 'required|string|in:' . join(',', $this->themes)
        ]);
        // Listing or opening a theme should not create or overwrite configuration files.
        $settings = config("theme.{$payload['name']}");
        if ($settings === null) {
            $file = $this->path . "{$payload['name']}/config.json";
            if (!File::exists($file)) abort(404);
            $definition = json_decode(File::get($file), true);
            $settings = [];
            foreach ($definition['configs'] ?? [] as $field) {
                $settings[$field['field_name']] = $field['default_value'] ?? '';
            }
        }
        return response(['data' => $settings]);
    }

    public function saveThemeConfig(Request $request)
    {
        $payload = $request->validate([
            'name' => 'required|string|in:' . join(',', $this->themes),
            'config' => 'required|string'
        ]);
        $payload['config'] = json_decode(base64_decode($payload['config']), true);
        if (!$payload['config'] || !is_array($payload['config'])) abort(500, '参数有误');
        $themeConfigFile = public_path("theme/{$payload['name']}/config.json");
        if (!File::exists($themeConfigFile)) abort(500, '主题不存在');
        $themeConfig = json_decode(File::get($themeConfigFile), true);
        if (!isset($themeConfig['configs']) || !is_array($themeConfig)) abort(500, '主题配置文件有误');
        $validateFields = array_column($themeConfig['configs'], 'field_name');
        $config = (array) config("theme.{$payload['name']}", []);
        foreach ($validateFields as $validateField) {
            if (array_key_exists($validateField, $payload['config'])) {
                $config[$validateField] = $payload['config'][$validateField];
            }
        }

        File::ensureDirectoryExists(base_path() . '/config/theme/');

        SettingsFile::save(config_path("theme/{$payload['name']}.php"), $config);

        return response([
            'data' => $config
        ]);
    }
}
