<?php

namespace App\Http\Middleware;

use App\Support\PanelPreferences;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\App;

class Language
{
    private const PANEL = 'X-V2Board-Panel';
    public const ACTIVE = 'v2board.api_language';

    public function handle(Request $request, Closure $next)
    {
        $previous = App::getLocale();
        $locale = $this->resolve($request);
        try {
            App::setLocale($locale);
            $request->attributes->set(self::ACTIVE, true);
            $response = $next($request);
            $response->headers->set('Content-Language', $locale);
            $response->setVary(['Content-Language', self::PANEL], false);
            return $response;
        } finally {
            $request->attributes->remove(self::ACTIVE);
            App::setLocale($previous);
        }
    }

    public function resolve(Request $request): string
    {
        $panel = $this->panel($request);
        $requested = $this->singleHeader($request, 'Content-Language');
        if ($panel !== null) {
            $policy = PanelPreferences::forPanel($panel);
            return in_array($requested, $policy['enabled'], true) ? $requested : $policy['default'];
        }

        foreach (['admin', 'user'] as $name) {
            if (!in_array($requested, PanelPreferences::forPanel($name)['enabled'], true)) {
                return 'en-US';
            }
        }
        return $requested;
    }

    private function panel(Request $request): ?string
    {
        // Route ownership takes precedence. The hint never participates in authorization.
        $middleware = $request->route()?->middleware() ?? [];
        if (in_array('admin', $middleware, true)) return 'admin';
        if (in_array('user', $middleware, true)) return 'user';
        if ($request->is('api/v1/passport/*', 'api/v1/guest/*')) {
            $hint = $this->singleHeader($request, self::PANEL);
            if (in_array($hint, ['admin', 'user'], true)) return $hint;
        }
        return null;
    }

    private function singleHeader(Request $request, string $name): ?string
    {
        $values = $request->headers->all($name);
        return count($values) === 1 ? $values[0] : null;
    }
}
