<?php

namespace Tests\Feature;

use App\Support\PanelPreferences;
use Tests\TestCase;

class PanelPreferencesTest extends TestCase
{
    public function test_fresh_defaults_and_upgrade_clocks_are_independent_of_operational_time(): void
    {
        $clock = date_default_timezone_get();
        $zone = config('app.timezone');
        config(['frontend.install_version' => '1', 'v2board.panel_preferences' => []]);
        $fresh = PanelPreferences::forPanel('user');
        $this->assertSame(['en-US', 'fa-IR', 'zh-CN', 'ru-RU'], $fresh['enabled']);
        $this->assertSame($fresh['enabled'], array_keys($fresh['locales']));
        $this->assertSame(['English', 'فارسی', '简体中文', 'Русский'], array_column($fresh['locales'], 'name'));
        $this->assertSame(['ltr', 'rtl', 'ltr', 'ltr'], array_column($fresh['locales'], 'dir'));
        $this->assertSame('en-US', $fresh['default']);
        $this->assertFalse($fresh['readLegacy']);
        $this->assertSame([
            'preserveLegacy' => false, 'timeZone' => 'UTC', 'calendar' => 'gregory',
            'dateFormat' => 'YMD', 'hourCycle' => 'h23',
        ], $fresh['display']);

        foreach ([null, '', '0', 'future'] as $version) {
            config(['frontend.install_version' => $version, 'frontend.preferences.display' => true]);
            $upgrade = PanelPreferences::forPanel('admin');
            $this->assertTrue($upgrade['readLegacy']);
            $this->assertTrue($upgrade['display']['preserveLegacy']);
            $this->assertSame($version, config('frontend.install_version'));
        }
        $this->assertSame($clock, date_default_timezone_get());
        $this->assertSame($zone, config('app.timezone'));
    }

    public function test_invalid_settings_fail_closed_without_changing_config(): void
    {
        foreach ([[], ['fa-IR'], ['en-US', 'en-US'], ['en-US', 'zh-TW'], ['en-US', []],
            ['key' => 'en-US'], 'en-US', false, null] as $invalid) {
            $this->assertFalse(PanelPreferences::validLanguages($invalid));
            config(['v2board.panel_preferences.user' => ['enabled' => $invalid, 'default' => 'fa-IR']]);
            $policy = PanelPreferences::forPanel('user');
            $this->assertSame(['en-US'], $policy['enabled']);
            $this->assertSame('en-US', $policy['default']);
            $this->assertSame($invalid, config('v2board.panel_preferences.user.enabled'));
        }
        config([
            'frontend.install_version' => null,
            'frontend.preferences' => ['language' => 'false', 'display' => 1, 'account' => true],
            'v2board.panel_preferences.admin' => ['enabled' => ['en-US', 'ru-RU'], 'default' => 'fa-IR'],
            'v2board.panel_preferences.display' => [
                'timeZone' => '+03:30', 'calendar' => 'persian', 'hourCycle' => 'h24', 'dateFormat' => 'x',
            ],
        ]);
        $admin = PanelPreferences::forPanel('admin');
        $this->assertSame('en-US', $admin['default']);
        $this->assertSame(['language' => false, 'display' => false, 'account' => true], $admin['features']);
        $this->assertSame([
            'preserveLegacy' => true, 'timeZone' => 'UTC', 'calendar' => 'gregory',
            'dateFormat' => 'YMD', 'hourCycle' => 'h23',
        ], $admin['display']);
        $this->expectException(\InvalidArgumentException::class);
        PanelPreferences::forPanel('other');
    }

    public function test_guest_and_blade_share_only_the_public_policy_for_their_panel(): void
    {
        config([
            'frontend.install_version' => null,
            'frontend.preferences' => ['language' => true, 'display' => false, 'account' => false],
            'v2board.email_password' => 'private-mail-canary',
            'v2board.panel_preferences' => [
                'admin' => ['enabled' => ['en-US', 'zh-CN'], 'default' => 'zh-CN', 'token' => 'private-admin-canary'],
                'user' => ['enabled' => ['fa-IR', 'en-US'], 'default' => 'fa-IR', 'email' => 'private-user-canary'],
                'display' => ['timeZone' => 'Asia/Tehran', 'dateFormat' => 'DMY', 'hourCycle' => 'h12'],
            ],
        ]);
        $user = PanelPreferences::forPanel('user');
        $admin = PanelPreferences::forPanel('admin');
        $this->assertSame('zh-CN', $admin['default']);
        $this->assertSame('fa-IR', $user['default']);
        $this->assertSame(['language' => true, 'display' => false, 'account' => false], $user['features']);
        $this->assertSame([
            'preserveLegacy' => false, 'timeZone' => 'Asia/Tehran', 'calendar' => 'gregory',
            'dateFormat' => 'DMY', 'hourCycle' => 'h12',
        ], $user['display']);
        $response = $this->getJson('/api/v1/guest/comm/config')->assertOk();
        $this->assertSame($user, $response->json('data.preferences'));
        $response->assertJsonStructure(['data' => ['is_register_closed', 'logo', 'is_email_verify']])
            ->assertDontSee('private-')->assertDontSee('secure_path');
        $path = config('v2board.secure_path', config('v2board.frontend_admin_path', hash('crc32b', config('app.key'))));
        foreach (['/' => $user, '/' . $path => $admin] as $url => $policy) {
            $json = json_encode($policy, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT);
            $this->get($url)->assertOk()->assertDontSee('private-')
                ->assertSeeInOrder(['preferences: ' . $json, '/assets/panel-preferences.js', '/umi.js'], false);
        }
    }
}
