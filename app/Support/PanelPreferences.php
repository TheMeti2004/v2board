<?php

namespace App\Support;

use DateTimeZone;
use InvalidArgumentException;

/** Public bootstrap shared by Blade and the guest API. Never serialize the settings file. */
final class PanelPreferences
{
    private const LOCALES = [
        'en-US' => ['name' => 'English', 'dir' => 'ltr'],
        'fa-IR' => ['name' => 'فارسی', 'dir' => 'rtl'],
        'zh-CN' => ['name' => '简体中文', 'dir' => 'ltr'],
        'ru-RU' => ['name' => 'Русский', 'dir' => 'ltr'],
    ];

    public static function forPanel(string $panel): array
    {
        if (!in_array($panel, ['admin', 'user'], true)) {
            throw new InvalidArgumentException('Unknown panel');
        }

        $settings = config('v2board.panel_preferences', []);
        $languages = self::languages($settings[$panel] ?? []);
        $readLegacy = config('frontend.install_version') !== '1';

        return [
            'version' => 1,
            'panel' => $panel,
            'features' => [
                'language' => config('frontend.preferences.language') === true,
                'display' => config('frontend.preferences.display') === true,
                'account' => config('frontend.preferences.account') === true,
            ],
            'readLegacy' => $readLegacy,
            'locales' => self::LOCALES,
            'enabled' => $languages['enabled'],
            'default' => $languages['default'],
            'display' => self::display($settings['display'] ?? []),
            'operationalTimeZone' => config('app.timezone'),
        ];
    }

    private static function display(mixed $display): array
    {
        $zone = self::validTimeZone($display['timeZone'] ?? null) ? $display['timeZone'] : null;
        return [
            'preserveLegacy' => config('frontend.install_version') !== '1' && $zone === null,
            'timeZone' => $zone ?? 'UTC',
            'calendar' => 'gregory',
            'dateFormat' => in_array($display['dateFormat'] ?? null, ['YMD', 'DMY', 'MDY'], true)
                ? $display['dateFormat'] : 'YMD',
            'hourCycle' => ($display['hourCycle'] ?? null) === 'h12' ? 'h12' : 'h23',
        ];
    }

    private static function languages(mixed $policy): array
    {
        $enabled = is_array($policy) && array_key_exists('enabled', $policy)
            ? $policy['enabled'] : array_keys(self::LOCALES);
        if (!self::validLanguages($enabled)) $enabled = ['en-US'];
        $default = $policy['default'] ?? null;
        return [
            'enabled' => $enabled,
            'default' => in_array($default, $enabled, true) ? $default : 'en-US',
        ];
    }

    /** A change to an unrelated site field must not invalidate an independent draft. */
    public static function editor(array $config): array
    {
        $settings = $config['panel_preferences'] ?? [];
        $policies = [
            'admin' => self::languages($settings['admin'] ?? []),
            'user' => self::languages($settings['user'] ?? []),
        ];
        if (config('frontend.preferences.display') === true) {
            $policies['display'] = self::display($settings['display'] ?? []);
        }
        return $policies + [
            'version' => hash('sha256', json_encode($policies, JSON_THROW_ON_ERROR)),
            'operationalTimeZone' => config('app.timezone'),
        ];
    }

    /** Called with the latest settings while holding the shared writer lock. */
    public static function applyChanges(array $config, array $patch): array
    {
        $current = self::editor($config);
        if ($patch['version'] !== $current['version']) {
            abort(409, __('Language settings have changed. Reload and review your changes.'));
        }
        foreach (['admin', 'user'] as $panel) {
            if (!isset($patch[$panel])) continue;
            $next = array_replace($current[$panel], $patch[$panel]);
            if (!self::validLanguages($next['enabled']) || !in_array($next['default'], $next['enabled'], true)) {
                abort(422, __('Invalid parameter'));
            }
            if ($next !== $current[$panel]) {
                $config['panel_preferences'][$panel] = array_replace(
                    $config['panel_preferences'][$panel] ?? [], $next
                );
            }
        }
        if (isset($patch['display'])) {
            $display = $patch['display'];
            if (array_key_exists('timeZone', $display) && !self::validTimeZone($display['timeZone'])) {
                // A null zone explicitly restores pre-upgrade behaviour on an existing installation.
                if ($display['timeZone'] !== null || config('frontend.install_version') === '1') {
                    abort(422, __('Invalid parameter'));
                }
            }
            $next = array_replace($config['panel_preferences']['display'] ?? [], $display);
            if (self::display($next)['preserveLegacy'] && $display !== ['timeZone' => null]) {
                abort(422, __('Invalid parameter'));
            }
            $config['panel_preferences']['display'] = $next;
        }
        return $config;
    }

    public static function validLanguages(mixed $codes): bool
    {
        if (!is_array($codes) || !array_is_list($codes) || !in_array('en-US', $codes, true)) {
            return false;
        }
        foreach ($codes as $code) {
            if (!is_string($code) || !isset(self::LOCALES[$code])) {
                return false;
            }
        }
        return count(array_unique($codes)) === count($codes);
    }

    public static function validTimeZone(mixed $zone): bool
    {
        return is_string($zone) && in_array($zone, DateTimeZone::listIdentifiers(), true);
    }
}
