<?php

namespace App\Http\Controllers\V1\Guest;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Services\OrderService;
use App\Services\PaymentService;
use App\Services\TelegramService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class PaymentController extends Controller
{
    public function notify($method, $uuid, Request $request)
    {
        try {
            $paymentService = new PaymentService($method, null, $uuid);
            $verify = $paymentService->notify($request->input());
            if (!$verify) abort(500, 'verify error');
            if (!$this->handle($verify['trade_no'], $verify['callback_no'])) {
                abort(500, 'handle error');
            }
            return(isset($verify['custom_result']) ? $verify['custom_result'] : 'success');
        } catch (\Exception $e) {
            abort(500, 'fail');
        }
    }

    private function handle($tradeNo, $callbackNo)
    {
        $order = Order::where('trade_no', $tradeNo)->first();
        if (!$order) {
            abort(500, 'order is not found');
        }
        $orderService = new OrderService($order);
        if (!$orderService->paid($callbackNo)) {
            // A cancellation or another verified notification may have won the race.
            if ($order->status === 0) $order->refresh();
            if ($order->status === 2) {
                Log::warning('Payment received for cancelled order', [
                    'trade_no' => $tradeNo,
                    'callback_no' => $callbackNo,
                ]);
            }
            return in_array($order->status, [1, 2, 3, 4], true);
        }
        $telegramService = new TelegramService();
        $telegramService->sendMessageWithAdmin(fn ($recipient) =>
            '💰 ' . $recipient->text('bot.paid') . ' ' . ($order->total_amount / 100) . ' ' . config('v2board.currency', 'CNY')
            . "\n" . $recipient->text('bot.order') . ' ' . $order->trade_no
        );
        return true;
    }
}
