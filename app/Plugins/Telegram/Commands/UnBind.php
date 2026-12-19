<?php

namespace App\Plugins\Telegram\Commands;

use App\Models\User;
use App\Support\NotificationContext;
use App\Plugins\Telegram\Telegram;

class UnBind extends Telegram {
    public $command = '/unbind';
    public $description = 'bot.unbind';

    public function handle($message, $match = []) {
        if (!$message->is_private) return;
        $user = User::where('telegram_id', $message->chat_id)->first();
        $telegramService = $this->telegramService;
        if (!$user) {
            $telegramService->sendMessage($message->chat_id, NotificationContext::recipient(null)->text('bot.linkFirst'));
            return;
        }
        $recipient = NotificationContext::recipient($user->id);
        $user->telegram_id = NULL;
        if (!$user->save()) {
            abort(500, $recipient->text('bot.error'));
        }
        $telegramService->sendMessage($message->chat_id, $recipient->text('bot.unlinked'));
    }
}
