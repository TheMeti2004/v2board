<?php

namespace App\Http\Routes\V1;

use Illuminate\Contracts\Routing\Registrar;

class HealthRoute
{
    public function map(Registrar $router)
    {
        $router->get('/health', 'V1\HealthController@show');
    }
}
