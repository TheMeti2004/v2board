<?php

namespace Tests\Integration;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Cache;

final class QueueProbe implements ShouldQueue
{
    use Queueable, InteractsWithQueue;

    public $tries = 2;
    public $failures;
    public $started;

    public function __construct(string $queue, int $failures = 0)
    {
        $this->onQueue($queue);
        $this->failures = $failures;
        $this->started = microtime(true);
    }

    public function handle(): void
    {
        $key = 'probe:' . $this->queue . ':' . $this->failures;
        Cache::put($key . ':attempts', $this->attempts(), 120);
        if ($this->attempts() <= $this->failures) throw new \RuntimeException('Expected test retry');
        Cache::put($key . ':wait', microtime(true) - $this->started, 120);
    }
}
