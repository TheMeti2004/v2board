<?php

namespace App\Console;

use App\Utils\CacheKey;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Console\Kernel as ConsoleKernel;
use Illuminate\Support\Facades\Cache;

class Kernel extends ConsoleKernel
{
    /**
     * The Artisan commands provided by your application.
     *
     * @var array
     */
    protected $commands = [
        //
    ];

    /**
     * Define the application's command schedule.
     *
     * @param \Illuminate\Console\Scheduling\Schedule $schedule
     * @return void
     */
    protected function schedule(Schedule $schedule)
    {
        Cache::put(CacheKey::get('SCHEDULE_LAST_CHECK_AT', null), time());
        // traffic
        $schedule->command('traffic:update')->everyMinute()->onOneServer()->withoutOverlapping();
        // v2board
        $schedule->command('v2board:statistics')->dailyAt('0:10')->onOneServer()->withoutOverlapping();
        // check
        $schedule->command('check:order')->everyMinute()->onOneServer()->withoutOverlapping();
        $schedule->command('check:commission')->everyFifteenMinutes()->onOneServer()->withoutOverlapping();
        $schedule->command('check:ticket')->everyMinute()->onOneServer()->withoutOverlapping();
        $schedule->command('check:renewal')->dailyAt('22:30')->onOneServer()->withoutOverlapping();
        // reset
        $schedule->command('reset:traffic')->daily()->onOneServer()->withoutOverlapping();
        $schedule->command('reset:log')->daily()->onOneServer()->withoutOverlapping();
        // send
        $schedule->command('send:remindMail')->dailyAt('11:30')->onOneServer()->withoutOverlapping();
        // horizon metrics
        $schedule->command('horizon:snapshot')->everyFiveMinutes()->onOneServer()->withoutOverlapping();
    }

    /**
     * Register the commands for the application.
     *
     * @return void
     */
    protected function commands()
    {
        $this->load(__DIR__ . '/Commands');

        require base_path('routes/console.php');
    }
}
