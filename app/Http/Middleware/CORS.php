<?php

namespace App\Http\Middleware;

use Closure;

class CORS
{
    public function handle($request, Closure $next)
    {
        if (!$request->is(...config('cors.paths'))) return $next($request);

        $origin = $request->headers->get('Origin');
        $allowed = $origin && $origin !== 'null' && $origin !== '*'
            && in_array($origin, config('cors.allowed_origins'), true);
        $preflight = $request->isMethod('OPTIONS') && $origin
            && $request->headers->has('Access-Control-Request-Method');

        if ($preflight) {
            $method = $request->headers->get('Access-Control-Request-Method');
            $allowed = $allowed && in_array($method, config('cors.allowed_methods'), true);
            $response = response('', $allowed ? 204 : 403);
            $response->setVary(['Access-Control-Request-Method', 'Access-Control-Request-Headers'], false);
        } else {
            $response = $next($request);
        }

        $response->setVary('Origin', false);
        if ($allowed) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            if ($preflight) {
                $response->headers->set('Access-Control-Allow-Methods', implode(', ', config('cors.allowed_methods')));
                $response->headers->set('Access-Control-Allow-Headers', implode(', ', config('cors.allowed_headers')));
                $response->headers->set('Access-Control-Max-Age', (string) config('cors.max_age'));
            } else {
                $response->headers->set('Access-Control-Expose-Headers', implode(', ', config('cors.exposed_headers')));
            }
        }
        return $response;
    }
}
