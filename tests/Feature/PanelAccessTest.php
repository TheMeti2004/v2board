<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\AuthService;
use App\Utils\CacheKey;
use Firebase\JWT\JWT;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Laravel\Horizon\Horizon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PanelAccessTest extends TestCase
{
    private $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = '/api/v1/' . config('v2board.secure_path',
            config('v2board.frontend_admin_path', hash('crc32b', config('app.key')))) . '/user/';
        config([
            'app.key' => 'base64:' . base64_encode(random_bytes(32)),
            'database.default' => 'roles',
            'database.connections.roles' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'cache.default' => 'array',
            'frontend.admin' => 'new',
            'logging.default' => 'single',
        ]);
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, email TEXT, is_admin INTEGER,
            is_staff INTEGER, banned INTEGER DEFAULT 0, token TEXT, updated_at INTEGER)');
        DB::statement('CREATE TABLE v2_plan (id INTEGER PRIMARY KEY)');
        DB::statement('CREATE TABLE v2_order (id INTEGER PRIMARY KEY, user_id INTEGER, trade_no TEXT,
            status INTEGER, updated_at INTEGER)');
        foreach ([1, 2, 3, 4] as $id) {
            DB::table('v2_user')->insert(['id' => $id, 'email' => "member$id@example.test",
                'is_admin' => (int) ($id === 3), 'is_staff' => (int) ($id === 2), 'token' => "fixture$id"]);
        }
        DB::table('v2_order')->insert(['user_id' => 1, 'trade_no' => 'fixture', 'status' => 0]);
        // Staff endpoints remain disabled. Exercise the alias only on a test route.
        $this->app['router']->get('/_test/staff', function () { return response('ok'); })->middleware('staff');
        $this->app['router']->get('/_test/horizon', function (Request $request) {
            return response('', Horizon::check($request) ? 200 : 403);
        })->middleware(config('horizon.middleware'));
    }

    private function headersFor(int $id): array
    {
        if (!$id) return [];
        $auth = new AuthService(User::findOrFail($id));
        return ['Authorization' => $auth->generateAuthData(request())['auth_data']];
    }

    public static function roles(): array
    {
        return [
            'guest' => [0, 403, 403, 403],
            'user' => [1, 200, 403, 403],
            'staff' => [2, 200, 200, 403],
            'admin' => [3, 200, 403, 200],
        ];
    }

    /** @dataProvider roles */
    #[DataProvider('roles')]
    public function test_roles_on_panel_routes($id, $user, $staff, $admin): void
    {
        $headers = $this->headersFor($id);
        $this->getJson('/api/v1/user/checkLogin', $headers)->assertStatus($user);
        $this->getJson('/_test/staff', $headers)->assertStatus($staff);
        $this->getJson('/_test/horizon', $headers)->assertStatus($admin);
        $this->assertFalse(Horizon::check(Request::create('/monitor')));
        $filter = ['filter' => [['key' => 'email', 'condition' => '=', 'value' => 'member4@example.test']]];
        ob_start();
        try {
            $result = $this->postJson($this->admin . 'dumpCSV', $filter, $headers);
        } finally {
            $csv = ob_get_clean();
        }
        $result->assertStatus($admin);
        if ($admin === 200) $this->assertStringContainsString('member4@example.test', $csv);
        else $this->assertSame('', $csv);
        $preview = $this->postJson($this->admin . 'previewScope', $filter + ['action' => 'ban'], $headers)
            ->assertStatus($admin);
        $body = $filter + ($preview->json('data') ?? []);
        $this->postJson($this->admin . 'bulk/ban', $body, $headers)->assertStatus($admin);
        if ($admin === 200) $this->postJson($this->admin . 'bulk/ban', $body, $headers)->assertStatus(409);
        $this->assertSame($admin === 200 ? [4] : [], User::where('banned', 1)->pluck('id')->all());
    }

    public function test_admin_preview_requires_explicit_authentication_even_with_a_session_cookie(): void
    {
        $headers = $this->headersFor(3);
        $path = $this->admin . 'previewScope';
        $body = ['action' => 'ban', 'filter' => [
            ['key' => 'email', 'condition' => '=', 'value' => 'member4@example.test'],
        ]];
        $cookies = [config('session.cookie') => $headers['Authorization']];
        $this->call('POST', $path, $body, $cookies, [], [
            'HTTP_ORIGIN' => 'https://other.example.test', 'HTTP_SEC_FETCH_SITE' => 'cross-site',
        ])->assertForbidden()->assertHeaderMissing('Access-Control-Allow-Origin');
        $this->postJson($path, $body, $headers)->assertOk()->assertHeaderMissing('Set-Cookie');
    }

    public function test_panel_routes_use_the_custom_authentication_middleware(): void
    {
        $this->assertNull(config('auth.guards.api'));
        $this->assertSame(['admin'], config('horizon.middleware'));
        $unexpected = [];
        foreach ($this->app['router']->getRoutes() as $route) {
            if (in_array('auth:api', $route->middleware(), true) || strpos($route->uri(), 'api/v1/staff/') === 0) {
                $unexpected[] = $route->uri();
            }
        }
        $this->assertSame([], $unexpected);
    }

    public function test_framework_provider_uses_the_panel_model_without_granting_panel_access(): void
    {
        $guard = $this->app['auth']->guard('web');
        $provider = $guard->getProvider();
        $this->assertInstanceOf(\Illuminate\Contracts\Auth\UserProvider::class, $provider);
        $user = $provider->retrieveById(3);
        $this->assertInstanceOf(User::class, $user);
        $this->assertInstanceOf(\Illuminate\Contracts\Auth\Authenticatable::class, $user);
        $this->assertSame(3, $user->getAuthIdentifier());
        $user->password = 'fixture-hash';
        $this->assertSame('fixture-hash', $user->getAuthPassword());
        $this->assertSame('', $user->getRememberTokenName());
        $user->setRememberToken('unused');
        $this->assertArrayNotHasKey('remember_token', $user->getAttributes());
        $guard->setUser($user);
        $this->getJson('/api/v1/user/checkLogin')->assertForbidden();
        $this->getJson($this->admin . 'fetch')->assertForbidden();
        $this->getJson('/monitor/api/masters')->assertForbidden();
    }

    /** @dataProvider roles */
    #[DataProvider('roles')]
    public function test_personal_orders_are_owner_scoped($id, $user, $staff, $admin): void
    {
        $headers = $this->headersFor($id);
        // Keep the existing API error for orders outside the current account.
        $expected = $id === 1 ? 200 : ($id ? 500 : 403);
        $check = $this->getJson('/api/v1/user/order/check?trade_no=fixture', $headers)->assertStatus($expected);
        if ($id === 1) $check->assertJsonPath('data', 0);
        else $this->assertNull($check->json('data'));
        $this->postJson('/api/v1/user/order/cancel', ['trade_no' => 'fixture'], $headers)->assertStatus($expected);
        $this->assertSame($id === 1 ? 2 : 0, DB::table('v2_order')->value('status'));
    }

    public function test_single_and_all_session_revocation_take_effect_immediately(): void
    {
        $first = $this->headersFor(1);
        $other = $this->headersFor(1);
        $url = '/api/v1/user/checkLogin';
        $this->getJson($url, $first)->assertOk();
        $sessions = $this->getJson('/api/v1/user/getActiveSession', $other)->assertOk()->json('data');
        $this->assertCount(2, $sessions);
        $this->assertArrayNotHasKey('auth_data', reset($sessions));
        $this->postJson('/api/v1/user/removeActiveSession', ['session_id' => array_key_first($sessions)], $other)
            ->assertOk()->assertJsonPath('data', true);
        $this->getJson($url, $first)->assertForbidden();
        $this->getJson($url, $other)->assertOk();
        (new AuthService(User::findOrFail(1)))->removeAllSession();
        $this->getJson($url, $other)->assertForbidden();
    }

    public function test_role_changes_suspension_and_deletion_are_immediate(): void
    {
        $headers = $this->headersFor(3);
        $this->getJson('/_test/horizon', $headers)->assertOk();
        User::whereKey(3)->update(['is_admin' => 0, 'is_staff' => 1]);
        $this->getJson('/_test/horizon', $headers)->assertForbidden();
        $this->getJson('/_test/staff', $headers)->assertOk();
        User::whereKey(3)->update(['banned' => 1]);
        $this->getJson('/api/v1/user/checkLogin', $headers)->assertForbidden();
        User::whereKey(3)->delete();
        $this->getJson('/_test/staff', $headers)->assertForbidden();
    }

    public function test_expired_and_malformed_sessions_are_rejected_including_legacy_tokens(): void
    {
        $route = '/api/v1/user/checkLogin';
        $key = CacheKey::get('USER_SESSIONS', 1);
        $headers = $this->headersFor(1);
        $sessions = Cache::get($key);
        $id = array_key_first($sessions);
        $claims = ['id' => 1, 'session' => $id];
        $legacy = JWT::encode($claims, config('app.key'), 'HS256');
        $expired = JWT::encode($claims + ['exp' => time() - 10], config('app.key'), 'HS256');
        foreach (['invalid', ['invalid'], $expired] as $value) {
            $this->getJson($route . '?' . http_build_query(['auth_data' => $value]))->assertForbidden();
        }
        $this->getJson($route, ['Authorization' => $legacy])->assertOk();
        $sessions[$id]['login_at'] -= 86400 * config('auth.panel_session_days');
        Cache::put($key, $sessions, 60);
        $this->getJson($route, ['Authorization' => $legacy])->assertForbidden();
        $this->getJson($route, $headers)->assertForbidden();
    }
}
