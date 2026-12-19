<?php

namespace App\Plugins\Telegram\Commands;

use App\Models\User;
use App\Support\NotificationContext;
use App\Plugins\Telegram\Telegram;

class GetLatestUrl extends Telegram {
    public $command = '/getlatesturl';
    public $description = 'bot.getlatesturl';

    public function handle($message, $match = []) {
        $telegramService = $this->telegramService;
        $id = User::where('telegram_id', $message->chat_id)->value('id');
        $recipient = NotificationContext::recipient($id);
        $text = $recipient->text('bot.site', ['name' => config('v2board.app_name', 'V2Board')]);
        $telegramService->sendMessage($message->chat_id, $text . "\n" . config('v2board.app_url'));
    }
}
