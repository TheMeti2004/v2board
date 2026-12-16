<?php

namespace App\Providers;

use App\Utils\CacheKey;
use Illuminate\Console\Events\ScheduledTaskStarting;
use Illuminate\Foundation\Support\Providers\EventServiceProvider as ServiceProvider;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;

class EventServiceProvider extends ServiceProvider
{
    /**
     * The event listener mappings for the application.
     *
     * @var array
     */
    protected $listen = [
    ];

    /**
     * Register any events for your application.
     *
     * @return void
     */
    public function boot()
    {
        parent::boot();

        // Listing or resolving the schedule must not report a running scheduler.
        Event::listen(ScheduledTaskStarting::class, static function () {
            Cache::put(CacheKey::get('SCHEDULE_LAST_CHECK_AT', null), time());
        });
    }
}
