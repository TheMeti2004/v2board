<?php

namespace App\Console\Commands;

use App\Models\Plan;
use App\Models\Order;
use App\Models\User;
use App\Services\OrderService;
use App\Utils\Helper;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class CheckRenewal extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'check:renewal';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = '自动续费';

    public function handle()
    {
        $now = now()->getTimestamp();
        $eligible = User::where('auto_renewal', 1)->whereNotNull('plan_id')
            ->where('expired_at', '>', $now)->where('expired_at', '<', $now + 2 * 86400);

        $failed = false;
        (clone $eligible)->select('id')->chunkById(200, function ($batch) use ($eligible, &$failed) {
            foreach ($batch as $candidate) {
                try {
                    DB::transaction(function () use ($eligible, $candidate) {
                        // Recheck the window under the same lock as the wallet debit.
                        $user = (clone $eligible)->lockForUpdate()->find($candidate->id);
                        if (!$user) return;
                        $this->renew($user);
                    });
                } catch (\Throwable $error) {
                    // A database failure must roll back both the charge and the new expiry.
                    $failed = true;
                    report($error);
                }
            }
        });
        return $failed ? 1 : 0;
    }

    private function renew(User $user): void
    {
        $period = Order::where('user_id', $user->id)->where('plan_id', $user->plan_id)
            ->whereIn('period', array_keys(OrderService::STR_TO_TIME))->where('status', 3)
            ->orderByDesc('created_at')->orderByDesc('id')->value('period');
        $plan = Plan::find($user->plan_id);
        $price = $plan && $period ? $plan[$period] : null;
        if (!$plan || !$plan->renew || $price === null || $price < 0 || $user->balance < $price) {
            $user->auto_renewal = 0;
            $user->save();
            return;
        }

        // Preserve the existing automatic renewal tariff: the listed period price.
        $order = new Order([
            'user_id' => $user->id, 'plan_id' => $plan->id, 'period' => $period,
            'trade_no' => Helper::generateOrderNo(), 'balance_amount' => $price,
            'total_amount' => 0, 'discount_amount' => 0, 'type' => 2, 'status' => 3,
        ]);
        $user->balance -= $price;
        $user->expired_at = OrderService::periodEnd($period, $user->expired_at);
        if (!$user->save() || !$order->save()) {
            throw new \RuntimeException('Automatic renewal failed');
        }
    }
}
