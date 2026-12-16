<?php
namespace App\Http\Routes\V1;

use App\Providers\RouteServiceProvider;
use Illuminate\Contracts\Routing\Registrar;

class ServerRoute
{
    public function map(Registrar $router)
    {
        $router->group([
            'prefix' => 'server'
        ], function ($router) {
            $router->match(RouteServiceProvider::SERVER_METHODS, '/{class}/{action}', function($class, $action) {
                $ctrl = \App::make("\\App\\Http\\Controllers\\V1\\Server\\" . ucfirst($class) . "Controller");
                return \App::call([$ctrl, $action]);
            });
        });
    }
}
