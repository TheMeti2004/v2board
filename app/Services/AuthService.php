<?php

namespace App\Services;

use App\Utils\CacheKey;
use App\Utils\Helper;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use App\Models\User;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Support\Facades\Cache;
use Illuminate\Http\Request;

class AuthService
{
    private $user;

    public function __construct(User $user)
    {
        $this->user = $user;
    }

    public function generateAuthData(Request $request)
    {
        $guid = Helper::guid();
        $now = time();
        $authData = JWT::encode([
            'id' => $this->user->id,
            'session' => $guid,
            'exp' => $now + self::lifetime(),
        ], config('app.key'), 'HS256');
        $saved = $this->updateSessions(function (&$sessions) use ($guid, $request, $now) {
            $sessions[$guid] = [
                'ip' => $request->ip(),
                'login_at' => $now,
                'ua' => $request->userAgent(),
            ];
        });
        if (!$saved) abort(503);
        return [
            'token' => $this->user->token,
            'is_admin' => $this->user->is_admin,
            'auth_data' => $authData
        ];
    }

    public static function decryptAuthData($jwt)
    {
        try {
            if (!is_string($jwt) || $jwt === '') {
                return false;
            }
            $data = JWT::decode($jwt, new Key(config('app.key'), 'HS256'));
            if (!is_int($data->id ?? null) || !is_string($data->session ?? null)) return false;
        } catch (\UnexpectedValueException | \DomainException | \TypeError $e) {
            return false;
        }
        // Recheck the session and current role on every request, even for legacy JWTs.
        if (!isset(self::activeSessions($data->id)[$data->session])) return false;
        $user = User::select(['id', 'email', 'is_admin', 'is_staff'])
            ->where('banned', 0)->find($data->id);
        return $user ? $user->toArray() : false;
    }

    private static function lifetime(): int
    {
        return config('auth.panel_session_days', 30) * 86400;
    }

    private static function activeSessions($userId): array
    {
        $sessions = (array) Cache::get(CacheKey::get('USER_SESSIONS', $userId), []);
        $after = time() - self::lifetime();
        $active = [];
        foreach ($sessions as $id => $meta) {
            if (($meta['login_at'] ?? 0) <= $after) continue;
            unset($meta['auth_data']);
            $active[$id] = $meta;
        }
        return $active;
    }

    private function updateSessions(callable $change): bool
    {
        $key = CacheKey::get('USER_SESSIONS', $this->user->id);
        $write = function () use ($key, $change) {
            $sessions = $this->getSessions();
            $change($sessions);
            return Cache::put($key, $sessions, self::lifetime());
        };
        $store = Cache::getStore();
        return $store instanceof LockProvider ? $store->lock($key . ':lock', 10)->block(3, $write) : $write();
    }

    public function getSessions()
    {
        return self::activeSessions($this->user->id);
    }

    public function removeSession($sessionId)
    {
        if (!is_string($sessionId) || $sessionId === '') return false;
        return $this->updateSessions(function (&$sessions) use ($sessionId) {
            unset($sessions[$sessionId]);
        });
    }

    public function removeAllSession()
    {
        return $this->updateSessions(function (&$sessions) {
            $sessions = [];
        });
    }
}
