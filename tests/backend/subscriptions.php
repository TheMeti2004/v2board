<?php

use App\Models\Order;
use App\Models\User;
use App\Services\OrderService;
use App\Services\UserService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;

// Called only by the guarded MySQL integration runner. Restore the original fixtures afterwards.
assertTestStack();
$resetMethod = config('v2board.reset_traffic_method');
DB::beginTransaction();
try {
    Carbon::setTestNow('2027-04-16 12:00:00');
    $start = strtotime('2027-04-01 12:00:00');
    $expiry = strtotime('2027-05-01 12:00:00');
    $member = User::findOrFail(2);
    $member->update(['expired_at' => $expiry, 'transfer_enable' => 1000, 'u' => 200, 'd' => 100, 'balance' => 300]);
    $previous = Order::create([
        'user_id' => 2, 'plan_id' => 1, 'trade_no' => 'previous', 'type' => 1, 'period' => 'month_price',
        'created_at' => $start, 'updated_at' => $start, 'total_amount' => 901, 'balance_amount' => 100, 'status' => 3,
    ]);
    $change = function () use ($buyer) {
        $result = api('/api/v1/user/order/save', $buyer, ['plan_id' => 2, 'period' => 'month_price']);
        return Order::where('trade_no', json_decode($result, true)['data'])->firstOrFail();
    };
    // Half a month remains. The legacy formula credits 25% when traffic is sufficient.
    DB::table('v2_plan')->where('id', 2)->update(['month_price' => 500]);
    foreach ([1000 => 250, 1001 => 250, 1002 => 251, 1003 => 251] as $paid => $credit) {
        $previous->update(['total_amount' => $paid - 100]);
        $order = $change();
        $debit = 500 - $credit;
        check([$order->type, $order->surplus_amount, $order->balance_amount, $order->total_amount,
            $member->refresh()->balance] === [3, $credit, $debit, 0, 300 - $debit], "integer credit $paid");
        api('/api/v1/user/order/cancel', $buyer, ['trade_no' => $order->trade_no]);
        check($member->refresh()->balance === 300 && $previous->refresh()->status === 3, 'exact cancellation');
    }

    $previous->update(['total_amount' => 900]);
    $member->update(['u' => 700, 'd' => 100]);
    $order = $change();
    check([$order->surplus_amount, $order->balance_amount, $order->total_amount] === [100, 300, 100],
        'traffic cap, wallet and outstanding amount');
    api('/api/v1/user/order/cancel', $buyer, ['trade_no' => $order->trade_no]);
    $member->refresh()->update(['u' => 100]);
    DB::table('v2_plan')->where('id', 2)->update(['month_price' => 200]);
    $order = $change();
    check([$order->total_amount, $order->refund_amount] === [0, 50], 'cheaper plan credit');
    $order->update(['status' => 1]);
    (new OrderService($order))->open();
    (new OrderService($order))->open();
    $member->refresh();
    check([$member->plan_id, $member->expired_at, $member->balance, $previous->refresh()->status] ===
        [2, strtotime('2027-05-16 12:00:00'), 350, 4], 'switch date and single refund');
    echo "Plan changes, traffic limits, four exact cancellations and single refund passed.\n";

    $member->update(['expired_at' => strtotime('2028-01-31 00:01:02'), 'balance' => 500, 'auto_renewal' => 1]);
    Carbon::setTestNow('2028-01-29 00:01:02');
    check(Artisan::call('check:renewal') === 0 && $member->refresh()->balance === 500, '48 hours excluded');
    Carbon::setTestNow('2028-01-29 00:01:03');
    check(Artisan::call('check:renewal') === 0 && Artisan::call('check:renewal') === 0, 'automatic renewal');
    $member->refresh();
    $renewal = Order::where('type', 2)->where('user_id', 2)->sole();
    check([$member->balance, $member->expired_at, $renewal->balance_amount, $renewal->total_amount,
        $renewal->status] === [300, strtotime('2028-03-02 00:01:02'), 200, 0, 3], 'renewal charged once');
    $member->update(['expired_at' => now()->getTimestamp() + 1, 'balance' => 199]);
    check(Artisan::call('check:renewal') === 0 && $member->refresh()->balance === 199
        && $member->auto_renewal === 0 && Order::where('type', 2)->where('user_id', 2)->count() === 1,
        'insufficient funds');
    echo "Automatic renewal window, leap month, repeat run and insufficient balance passed.\n";

    Carbon::setTestNow('2028-02-29 00:00:00');
    $member->update(['expired_at' => strtotime('2028-05-31'), 'u' => 75, 'd' => 25]);
    DB::table('v2_plan')->where('id', 2)->update(['reset_traffic_method' => 1]);
    config(['v2board.reset_traffic_method' => 3]);
    $other = User::findOrFail(3);
    $other->update(['expired_at' => strtotime('2032-02-29'), 'u' => 33, 'd' => 22, 'plan_id' => 1]);
    DB::table('v2_plan')->where('id', 1)->update(['reset_traffic_method' => null]);
    check((new UserService())->getResetDay($member) === 0, 'displayed reset date');
    check(Artisan::call('reset:traffic') === 0 && !Redis::exists('traffic_reset_lock'), 'reset command and lock');
    $member->refresh();
    $other->refresh();
    check([$member->u, $member->d, $other->u, $other->d] === [0, 0, 33, 22], 'month end and annual policy');
    echo "Displayed reset day, leap-day traffic reset and default annual policy passed.\n";
} finally {
    Carbon::setTestNow();
    config(['v2board.reset_traffic_method' => $resetMethod]);
    DB::rollBack();
}
