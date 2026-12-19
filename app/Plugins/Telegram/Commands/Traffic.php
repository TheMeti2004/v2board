<?php

namespace App\Plugins\Telegram\Commands;

use App\Models\User;
use App\Support\NotificationContext;
use App\Plugins\Telegram\Telegram;
use App\Utils\Helper;

class Traffic extends Telegram {
    public $command = '/traffic';
    public $description = 'bot.usage';

    public function handle($message, $match = []) {
        $telegramService = $this->telegramService;
        if (!$message->is_private) return;
        $user = User::where('telegram_id', $message->chat_id)->first();
        if (!$user) {
            $telegramService->sendMessage($message->chat_id, NotificationContext::recipient(null)->text('bot.linkFirst'));
            return;
        }
        $transferEnable = Helper::trafficConvert($user->transfer_enable);
        $up = Helper::trafficConvert($user->u);
        $down = Helper::trafficConvert($user->d);
        $remaining = Helper::trafficConvert($user->transfer_enable - ($user->u + $user->d));
        $recipient = NotificationContext::recipient($user->id);
        $text = '🚥 ' . $recipient->text('bot.traffic') . "\n$transferEnable / $remaining\n"
            . $recipient->text('bot.transfer') . "\n$up / $down";
        $telegramService->sendMessage($message->chat_id, $text);
    }
}
