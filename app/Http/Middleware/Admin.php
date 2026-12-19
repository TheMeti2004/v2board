<?php

namespace App\Http\Middleware;

use App\Exceptions\PanelError;
use App\Services\AuthService;
use Closure;

class Admin
{
    /**
     * Handle an incoming request.
     *
     * @param \Illuminate\Http\Request $request
     * @param \Closure $next
     * @return mixed
     */
    public function handle($request, Closure $next)
    {
        $authorization = $request->input('auth_data') ?? $request->header('authorization');
        if (!$authorization) throw new PanelError('session_expired', 403);

        $user = AuthService::decryptAuthData($authorization);
        if (!$user || !$user['is_admin']) throw new PanelError('session_expired', 403);
        $request->attributes->set('panel_admin_id', $user['id']);
        $request->merge([
            'user' => $user
        ]);
        return $next($request);
    }
}
