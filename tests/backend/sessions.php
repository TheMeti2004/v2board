<?php

use App\Utils\CacheKey;
use Firebase\JWT\JWT;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Redis;

assertTestStack();
$cache = Redis::connection('cache');
check($cache->client()->getOption(\Redis::OPT_PREFIX) === getenv('REDIS_PREFIX'), 'Redis connection prefix');
if (isUpgradeTestStack()) {
    // Use a harmless test object to check the real RedisStore, not just its config.
    $cache->setex('laravel_cache:object-check', 60, serialize(new stdClass()));
    check(Cache::get('object-check') instanceof __PHP_Incomplete_Class, 'cached class not restored');
    Cache::forget('object-check');
}

// Recreate a Laravel 8 session at the original Redis key, bypassing the
// current Cache driver. Only the time and the per-run signing key vary.
$oldKey = 'laravel_cache:USER_SESSIONS_8';
$now = time();
$legacySessions = [
    'previous' => ['ip' => '127.0.0.1', 'login_at' => $now, 'ua' => 'Fixture'],
    'expired' => ['ip' => '127.0.0.1', 'login_at' => $now - config('auth.panel_session_days') * 86400, 'ua' => 'Fixture'],
];
$cache->setex($oldKey, 300, serialize($legacySessions));
$oldToken = function ($id) {
    return JWT::encode(['id' => 8, 'session' => $id], config('app.key'), 'HS256');
};
$checkLogin = '/api/v1/user/checkLogin';
$previous = $oldToken('previous');
api($checkLogin, $previous);
api($checkLogin, $oldToken('expired'), null, 403);

$email = 'sample7@example.test';
$signIn = function ($password) use ($email) {
    $request = Request::create('/api/v1/passport/auth/login', 'POST', compact('email', 'password'));
    $response = app(Kernel::class)->handle($request);
    check($response->getStatusCode() === 200 && !$response->headers->getCookies(), 'stateless login');
    $data = json_decode($response->getContent(), true, 512, JSON_THROW_ON_ERROR)['data'];
    check($data['token'] === sprintf('%032d', 7) && !$data['is_admin'], 'unchanged client token');
    return $data['auth_data'];
};
$current = $signIn(getenv('E2E_PASSWORD'));
$active = json_decode(api('/api/v1/user/getActiveSession', $current), true, 512, JSON_THROW_ON_ERROR)['data'];
check(count($active) === 2 && isset($active['previous']) && !isset($active['expired'])
    && $cache->get($oldKey) === serialize($active), 'session write readable by Laravel 8');

// A browser-supplied cookie alone must not authorize a panel mutation.
// CORS by itself does not prevent a cross-site form submission.
$remove = '/api/v1/user/removeActiveSession';
$body = ['session_id' => 'previous'];
$request = Request::create($remove, 'POST', $body, [config('session.cookie') => $current], [],
    ['HTTP_ORIGIN' => 'https://other.example.test', 'HTTP_SEC_FETCH_SITE' => 'cross-site']);
$response = app(Kernel::class)->handle($request);
check($response->getStatusCode() === 403 && !$response->headers->has('Access-Control-Allow-Origin')
    && !$response->headers->getCookies(), 'cookie-only request rejected');
api($checkLogin, $previous);
api($remove, $current, $body);
api($checkLogin, $previous, null, 403);
api($checkLogin, $current);

$second = $signIn(getenv('E2E_PASSWORD'));
$codeKey = CacheKey::get('EMAIL_VERIFY_CODE', $email);
$code = (string) random_int(100000, 999999);
Cache::put($codeKey, $code, 300);
$newPassword = bin2hex(random_bytes(16));
$reset = api('/api/v1/passport/auth/forget', '', [
    'email' => $email, 'email_code' => $code, 'password' => $newPassword,
]);
check(json_decode($reset, true)['data'] === true && !Cache::has($codeKey), 'reset consumes test code');
api($checkLogin, $current, null, 403);
api($checkLogin, $second, null, 403);
api($checkLogin, $signIn($newPassword));
echo "Redis compatibility, login, cookie rejection, session removal and password reset passed.\n";
