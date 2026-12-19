<?php

namespace Tests\Support;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Support\Facades\Redis;

final class CalendarQueueProbe implements ShouldQueue
{
    public function __construct(public string $key) {}

    public function handle(): void
    {
        Redis::setex($this->key, 90, implode('|', [
            config('app.timezone'), date_default_timezone_get(), date('Y-m-d H:i', strtotime('2028-02-29 16:00 UTC')),
        ]));
    }
}
