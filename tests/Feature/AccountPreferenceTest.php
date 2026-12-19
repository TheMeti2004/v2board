<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\AuthService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class AccountPreferenceTest extends TestCase
{
    private const USER = '/api/v1/user/preferences';
    private string $admin;
    private array $headers;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'prefs',
            'database.connections.prefs' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'cache.default' => 'array',
            'frontend.preferences' => ['account' => true, 'language' => true, 'display' => true],
            'v2board.panel_preferences' => ['user' => ['enabled' => ['en-US', 'fa-IR', 'ru-RU']]],
        ]);
        $path = config('v2board.secure_path', config('v2board.frontend_admin_path', hash('crc32b', config('app.key'))));
        $this->admin = "/api/v1/$path/preferences";
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, is_admin INTEGER, is_staff INTEGER DEFAULT 0,
            banned INTEGER DEFAULT 0, email TEXT, token TEXT)');
        foreach ([1, 2] as $id) {
            DB::table('v2_user')->insert(['id' => $id, 'email' => "sample$id@example.test", 'is_admin' => (int) ($id === 1)]);
            $session = (new AuthService(User::findOrFail($id)))->generateAuthData(Request::create('/'));
            $this->headers[$id] = ['Authorization' => $session['auth_data']];
        }
    }

    private function install(): void
    {
        DB::statement('CREATE TABLE v2_user_preference (user_id INTEGER, panel TEXT, preferences TEXT, revision INTEGER,
            PRIMARY KEY (user_id, panel))');
    }

    public function test_missing_table_and_disabled_flag_do_not_require_migration_or_expose_data(): void
    {
        $this->getJson(self::USER, $this->headers[2])->assertOk()->assertExactJson(['data' => null]);
        $this->postJson(self::USER, [], $this->headers[2])->assertStatus(503);
        $this->install();
        $version = $this->getJson(self::USER, $this->headers[2])->json('data.version');
        $this->postJson(self::USER, ['version' => $version, 'language' => 'ru-RU'], $this->headers[2])->assertOk();
        config(['frontend.preferences.account' => false]);
        $this->getJson(self::USER, $this->headers[2])->assertForbidden();
        $this->postJson(self::USER, ['version' => $version], $this->headers[2])->assertForbidden();
        config(['frontend.preferences.account' => true]);
        $this->getJson(self::USER, $this->headers[2])->assertJsonPath('data.language', 'ru-RU');
        $this->assertSame(1, DB::table('v2_user_preference')->count());
    }

    public function test_owner_panel_and_version_are_bound_to_authenticated_routes(): void
    {
        $this->install();
        $this->getJson(self::USER)->assertForbidden();
        $this->postJson($this->admin, [], $this->headers[2] + ['X-V2Board-Panel' => 'admin'])->assertForbidden();
        $initial = $this->getJson(self::USER, $this->headers[1])->assertOk()
            ->assertJsonMissingPath('data.language')->assertJsonMissingPath('data.display');
        $this->assertTrue($initial->headers->hasCacheControlDirective('no-store'));
        $this->assertSame(0, DB::table('v2_user_preference')->count());
        $version = $initial->json('data.version');
        $patch = ['version' => $version, 'language' => 'fa-IR', 'display' => ['timeZone' => 'Asia/Tehran', 'hourCycle' => 'h12']];
        $this->postJson($this->admin, $patch, $this->headers[1])->assertStatus(409);
        $this->postJson(self::USER, $patch, $this->headers[2])->assertStatus(409);
        $saved = $this->postJson(self::USER, $patch, $this->headers[1])->assertOk()->json('data');
        $this->assertNotSame($version, $saved['version']);
        $this->postJson(self::USER, $patch, $this->headers[1])->assertStatus(409);
        $this->getJson(self::USER, $this->headers[2])->assertJsonMissingPath('data.language');
        $this->getJson($this->admin, $this->headers[1])->assertJsonMissingPath('data.language');
        $reset = ['version' => $saved['version'], 'language' => null, 'display' => ['hourCycle' => null]];
        $this->postJson(self::USER, $reset, $this->headers[1])->assertOk();
        $result = $this->getJson(self::USER, $this->headers[1])->json('data');
        $this->assertArrayHasKey('language', $result);
        $this->assertNull($result['language']);
        $this->assertSame(['timeZone' => 'Asia/Tehran', 'hourCycle' => null], $result['display']);
        $this->assertSame(1, DB::table('v2_user_preference')->count());
    }

    public function test_invalid_or_disabled_fields_cannot_change_any_preference(): void
    {
        $this->install();
        $version = $this->getJson(self::USER, $this->headers[1])->json('data.version');
        foreach ([[], ['user_id' => 2], ['panel' => 'admin'], ['language' => 'zh-CN'], ['language' => 'auto'],
            ['language' => ''], ['language' => '  '], ['language' => ['fa-IR']], ['user' => ['id' => 2], 'language' => 'fa-IR'],
            ['display' => null], ['display' => []], ['display' => ['timeZone' => '+03:30']], ['display' => ['timeZone' => '']],
            ['display' => ['timeZone' => 'Etc/GMT+2']], ['display' => ['calendar' => 'persian']],
            ['display' => ['hourCycle' => 'h24']], ['display' => ['dateFormat' => 'BAD']]] as $invalid) {
            $this->postJson(self::USER, ['version' => $version] + $invalid, $this->headers[1])->assertStatus(422);
        }
        $this->postJson(self::USER . '?language=fa-IR', ['version' => $version], $this->headers[1])->assertStatus(422);
        config(['frontend.preferences.display' => false]);
        $this->postJson(self::USER, ['version' => $version, 'language' => 'fa-IR', 'display' => ['timeZone' => 'UTC']],
            $this->headers[1])->assertStatus(422);
        $this->assertSame(0, DB::table('v2_user_preference')->count());
        DB::table('v2_user')->where('id', 1)->update(['is_admin' => 0]);
        $this->getJson($this->admin, $this->headers[1])->assertForbidden();
    }
}
