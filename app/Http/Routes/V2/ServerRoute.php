<?php
namespace App\Http\Routes\V2;

use App\Providers\RouteServiceProvider;
use Illuminate\Contracts\Routing\Registrar;

class ServerRoute
{
    public function map(Registrar $router)
    {
        $router->group([
            'prefix' => 'server'
        ], function ($router) {
            $router->match(RouteServiceProvider::SERVER_METHODS, '/config', function() {
                $ctrl = \App::make("\\App\\Http\\Controllers\\V2\\Server\\ServerController");
                return \App::call([$ctrl, 'config']);
            });
        });
    }
}
