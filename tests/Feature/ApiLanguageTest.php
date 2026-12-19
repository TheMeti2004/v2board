<?php

namespace Tests\Feature;

use App\Exceptions\PanelError;
use App\Http\Middleware\Language;
use App\Http\Requests\Admin\OrderAssign;
use App\Http\Requests\User\OrderSave;
use App\Http\Requests\User\TicketSave;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class ApiLanguageTest extends TestCase
{
    private const LOGIN = '/api/v1/passport/auth/login';
    private const EMAIL = [
        'en-US' => 'Email can not be empty',
        'fa-IR' => 'ایمیل را وارد کنید.',
        'zh-CN' => '邮箱不能为空',
        'ru-RU' => 'Введите адрес электронной почты.',
    ];

    private function splitPolicies(): void
    {
        config(['v2board.panel_preferences' => [
            'user' => ['enabled' => ['en-US', 'fa-IR', 'zh-CN'], 'default' => 'fa-IR'],
            'admin' => ['enabled' => ['en-US', 'ru-RU', 'zh-CN'], 'default' => 'ru-RU'],
        ]]);
    }

    public function test_shared_login_uses_the_panel_default_or_the_intersection_before_validation(): void
    {
        $this->splitPolicies();
        $this->assertSame('en-US', config('app.locale'));
        $this->assertSame('en-US', config('app.fallback_locale'));
        foreach ([
            ['admin', null, 'ru-RU'], ['user', null, 'fa-IR'], [null, null, 'en-US'],
            ['admin', 'fa-IR', 'ru-RU'], ['user', 'ru-RU', 'fa-IR'], ['admin', 'en-US', 'en-US'],
            [null, 'fa-IR', 'en-US'], [null, 'ru-RU', 'en-US'], [null, 'zh-CN', 'zh-CN'],
            ['unknown', 'ru-RU', 'en-US'], ['ADMIN', 'ru-RU', 'en-US'], ['admin,user', 'zh-CN', 'zh-CN'],
            ['user', 'zh-TW', 'fa-IR'], ['user', 'zh', 'fa-IR'], ['user', 'zh-cn', 'fa-IR'],
            ['user', 'zh-CN,en-US', 'fa-IR'], ['admin', 'en-US;q=1', 'ru-RU'], ['user', '../ru-RU', 'fa-IR'],
        ] as [$panel, $language, $expected]) {
            $headers = array_filter(['X-V2Board-Panel' => $panel, 'Content-Language' => $language]);
            $response = $this->postJson(self::LOGIN, ['panel' => 'admin'], $headers)->assertStatus(422)
                ->assertHeader('Content-Language', $expected)
                ->assertJsonPath('errors.email.0', self::EMAIL[$expected]);
            $this->assertSame(['message', 'errors'], array_keys($response->json()));
            $this->assertStringStartsWith(self::EMAIL[$expected], $response->json('message'));
            $this->assertContains('Content-Language', $response->getVary());
            $this->assertContains('X-V2Board-Panel', $response->getVary());
            $this->assertSame('en-US', app()->getLocale());
            $this->assertSame('en-US', app('translator')->getLocale());
        }
        $duplicate = Request::create(self::LOGIN, 'POST');
        $duplicate->headers->set('Content-Language', ['ru-RU', 'en-US']);
        $duplicate->headers->set('X-V2Board-Panel', ['admin', 'user']);
        $this->assertSame('en-US', (new Language())->resolve($duplicate));
    }

    public function test_exclusive_routes_override_the_hint_without_giving_access(): void
    {
        $this->splitPolicies();
        $admin = config('v2board.secure_path', config('v2board.frontend_admin_path', hash('crc32b', config('app.key'))));
        foreach ([
            ["$admin/plan/fetch", 'user', 'fa-IR', 'ru-RU'],
            ['user/info', 'admin', 'ru-RU', 'fa-IR'],
        ] as [$path, $panel, $language, $expected]) {
            $this->getJson('/api/v1/' . $path, ['X-V2Board-Panel' => $panel, 'Content-Language' => $language])
                ->assertForbidden()->assertHeader('Content-Language', $expected)
                ->assertHeader('X-V2Board-Error', 'session_expired')
                ->assertExactJson(['message' => __('Sign in again to continue', [], $expected)]);
        }
    }

    public function test_login_failure_has_one_code_in_four_languages_and_restores_the_locale(): void
    {
        config(['database.default' => 'language_test', 'v2board.password_limit_enable' => 0,
            'database.connections.language_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, email TEXT)');
        foreach (array_keys(self::EMAIL) as $locale) {
            $headers = ['Content-Language' => $locale];
            $this->postJson(self::LOGIN, ['email' => 'missing@example.test', 'password' => 'example123'], $headers)
                ->assertStatus(500)->assertHeader('Content-Language', $locale)
                ->assertHeader('X-V2Board-Error', 'invalid_credentials')
                ->assertExactJson(['message' => __('Incorrect email or password', [], $locale)]);
            $this->postJson(self::LOGIN, ['email' => 'invalid', 'password' => 'example123'], $headers)
                ->assertStatus(422)->assertHeader('X-V2Board-Error', 'email_invalid');
            $this->assertSame('en-US', app()->getLocale());
        }
    }

    public function test_errors_before_routing_have_a_localized_public_message_and_keep_headers(): void
    {
        $this->splitPolicies();
        $request = Request::create(self::LOGIN, 'POST');
        $request->headers->set('X-V2Board-Panel', 'user');
        $response = app(ExceptionHandler::class)->render($request, new HttpException(503, '', null, ['Retry-After' => '15']));
        $this->assertSame(503, $response->getStatusCode());
        $this->assertSame('15', $response->headers->get('Retry-After'));
        $this->assertSame('fa-IR', $response->headers->get('Content-Language'));
        $this->assertSame(['message' => 'سرویس موقتاً در دسترس نیست.'], $response->getData(true));
        $this->assertSame('en-US', app()->getLocale());
        $this->getJson('/api/v1/does-not-exist', ['Content-Language' => 'zh-CN'])
            ->assertNotFound()->assertExactJson(['message' => '未找到请求的资源']);
        $this->getJson('/api/v1/does-not-exist')->assertNotFound()->assertExactJson(['message' => 'Resource not found']);
    }

    public function test_password_bounds_and_verification_errors_are_distinct_in_all_languages(): void
    {
        foreach (array_keys(self::EMAIL) as $locale) {
            $headers = ['Content-Language' => $locale];
            $data = ['email' => 'member@example.test', 'email_code' => '123456', 'password' => 'example123'];
            $url = '/api/v1/passport/auth/forget';
            $this->postJson($url, ['password' => 'x'] + $data, $headers)
                ->assertStatus(422)->assertHeader('X-V2Board-Error', 'password_short');
            $error = $this->postJson($url, ['password' => str_repeat('x', 65)] + $data, $headers)
                ->assertStatus(422)->assertHeader('X-V2Board-Error', 'validation_failed');
            $this->assertStringContainsString('64', $error->json('errors.password.0'));
            $this->postJson($url, ['email_code' => 'xx'] + $data, $headers)
                ->assertStatus(422)->assertHeader('X-V2Board-Error', 'verification_invalid')
                ->assertJsonPath('errors.email_code.0', __('Incorrect email verification code', [], $locale));
        }
    }

    public function test_missing_json_line_falls_back_individually_without_changing_language(): void
    {
        __('Invalid parameter', [], 'en-US');
        app('translator')->addLines(['*.Test fallback' => 'English message for :name'], 'en-US');
        $this->app['router']->get('/api/v1/_test/translation', function () {
            return response()->json([
                __('Test fallback', ['name' => 'Demo']), __('No such panel message'), __('Email can not be empty'),
            ]);
        })->middleware('api');
        $this->getJson('/api/v1/_test/translation', ['Content-Language' => 'fa-IR'])
            ->assertOk()->assertExactJson(['English message for Demo', 'Request failed, please try again later', self::EMAIL['fa-IR']]);
    }

    public function test_validation_and_period_aliases_use_the_requested_language(): void
    {
        foreach (array_keys(self::EMAIL) as $locale) {
            app()->setLocale($locale);
            foreach (['Plan cycle cannot be empty', 'Wrong plan cycle',
                'This payment cycle cannot be purchased, please choose another cycle'] as $cycle) {
                $period = str_replace('cycle', 'period', $cycle);
                $this->assertTrue(app('translator')->hasForLocale($period, $locale));
                $this->assertTrue(app('translator')->hasForLocale($cycle, $locale));
                if ($locale !== 'en-US') $this->assertSame(__($period), __($cycle));
            }
            foreach ([new OrderSave(), new OrderAssign(), new TicketSave()] as $form) {
                $validator = Validator::make([], $form->rules(), $form->messages());
                $this->assertTrue($validator->fails());
                foreach ($validator->errors()->all() as $text) {
                    $this->assertDoesNotMatchRegularExpression('/^validation\.|:\w+/', $text);
                    if ($locale !== 'zh-CN') $this->assertDoesNotMatchRegularExpression('/\p{Han}/u', $text);
                }
            }
            $error = Validator::make(['id' => 0], ['id' => 'required|integer|min:1'])->errors()->first();
            $this->assertStringContainsString('1', $error);
            $this->assertStringNotContainsString('validation.', $error);
            $this->assertStringContainsString('Demo', __('Login to :name', ['name' => 'Demo']));
            $this->assertStringContainsString('12.5', (new PanelError('withdraw_minimum', parameters: ['limit' => 12.5]))->getMessage());
        }
    }
}
