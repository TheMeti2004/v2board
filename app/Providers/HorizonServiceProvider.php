<?php

namespace App\Providers;

use Illuminate\Http\Request;
use Laravel\Horizon\Horizon;
use Laravel\Horizon\HorizonApplicationServiceProvider;

class HorizonServiceProvider extends HorizonApplicationServiceProvider
{
    protected function authorization()
    {
        // Only the admin middleware sets this attribute, including in local mode.
        Horizon::auth(function (Request $request) {
            return (int) $request->attributes->get('panel_admin_id') > 0;
        });
    }
}
