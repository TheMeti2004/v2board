<?php

namespace App\Plugins\Telegram\Commands;

use App\Models\User;
use App\Support\NotificationContext;
use App\Plugins\Telegram\Telegram;
use App\Services\TicketService;

class ReplyTicket extends Telegram {
    public $regex = '/[#](.*)/';
    public $description = 'bot.reply';

    public function handle($message, $match = []) {
        if (!$message->is_private) return;
        $this->replayTicket($message, $match[1]);
    }


    private function replayTicket($msg, $ticketId)
    {
        $user = User::where('telegram_id', $msg->chat_id)->first();
        if (!$user) {
            abort(500, NotificationContext::recipient(null, 'admin')->text('bot.missing'));
        }
        if (!$msg->text) return;
        if (!($user->is_admin || $user->is_staff)) return;
        $ticketService = new TicketService();
        $ticketService->replyByAdmin(
            $ticketId,
            $msg->text,
            $user->id
        );
        $telegramService = $this->telegramService;
        $sender = NotificationContext::recipient($user->id, 'admin');
        $telegramService->sendMessage($msg->chat_id, $sender->text('bot.replied', ['id' => $ticketId]));
        $telegramService->sendMessageWithAdmin(fn ($recipient) =>
            $recipient->text('bot.answered', ['id' => $ticketId, 'email' => $user->email]), true
        );
    }
}
