<?php

namespace App\Console\Commands;

use App\Models\Plan;
use Illuminate\Console\Command;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use App\Services\TelegramService;
use App\Support\TrafficReset;
use Illuminate\Support\Facades\Redis;

class ResetTraffic extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'reset:traffic';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = '流量清空';

    public function handle()
    {
        $now = now()->getTimestamp();
        Redis::setex('traffic_reset_lock', 300, 1);
        try {
            $plans = Plan::get(['id', 'reset_traffic_method'])->groupBy(function (Plan $plan) {
                return TrafficReset::method($plan->reset_traffic_method);
            });
            foreach ($plans as $method => $group) {
                if ($method === TrafficReset::NEVER) continue;
                $users = User::where('expired_at', '>', $now)->whereIn('plan_id', $group->pluck('id'));
                if ($method === TrafficReset::MONTH_START || $method === TrafficReset::YEAR_START) {
                    $due = $method === TrafficReset::MONTH_START
                        ? date('d', $now) === '01' : date('m-d', $now) === '01-01';
                    if ($due) {
                        $this->retryTransaction(function () use ($users) {
                            $users->update(['u' => 0, 'd' => 0]);
                        });
                    }
                    continue;
                }

                $users->select(['id', 'expired_at'])->chunkById(500, function ($batch) use ($users, $method, $now) {
                    $ids = $batch->filter(function (User $user) use ($method, $now) {
                        return TrafficReset::daysUntil($method, $user->expired_at, $now) === 0;
                    })->modelKeys();
                    if (!$ids) return;
                    $this->retryTransaction(function () use ($users, $ids) {
                        (clone $users)->whereIn('id', $ids)->update(['u' => 0, 'd' => 0]);
                    });
                });
            }
        } finally {
            Redis::del('traffic_reset_lock');
        }
    }

    private function retryTransaction($callback)
    {
        $attempts = 0;
        $maxAttempts = 3;
        while ($attempts < $maxAttempts) {
            try {
                DB::transaction($callback);
                return;
            } catch (\Exception $e) {
                $attempts++;
                if ($attempts >= $maxAttempts || strpos($e->getMessage(), '40001') === false && strpos(strtolower($e->getMessage()), 'deadlock') === false) {
                    $telegramService = new TelegramService();
                    $when = time();
                    $telegramService->sendMessageWithAdmin(fn ($recipient) =>
                        $recipient->text('bot.resetFailed') . "\n" . $recipient->instant($when)
                    );
                    abort(500, '用户流量重置失败'. $e->getMessage());
                }
                sleep(5);
            }
        }
    }
}
