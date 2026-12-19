<?php

namespace App\Plugins\Telegram\Commands;

use App\Models\User;
use App\Support\NotificationContext;
use App\Plugins\Telegram\Telegram;
use App\Utils\Helper;
use Illuminate\Support\Facades\Cache;

class Bind extends Telegram {
    public $command = '/bind';
    public $description = 'bot.bind';

    public function handle($message, $match = []) {
        if (!$message->is_private) return;
        if (!isset($message->args[0])) {
            abort(500, NotificationContext::recipient(null)->text('bot.needUrl'));
        }
        $subscribeUrl = $message->args[0];
        $subscribeUrl = parse_url($subscribeUrl);
        parse_str($subscribeUrl['query'] ?? '', $query);
        $token = $query['token'] ?? null;
        if (!is_string($token) || !$token) {
            abort(500, NotificationContext::recipient(null)->text('bot.badUrl'));
        }
        $submethod = (int)config('v2board.show_subscribe_method', 0);
        switch ($submethod) {
            case 0:
                break;
            case 1:
                if (!Cache::has("otpn_{$token}")) {
                    abort(403, NotificationContext::recipient(null)->text('bot.badUrl'));
                }
                $usertoken = Cache::get("otpn_{$token}");
                $token = $usertoken;
                break;
            case 2:
                $usertoken = Cache::get("totp_{$token}");
                if (!$usertoken) {
                    $timestep = (int)config('v2board.show_subscribe_expire', 5) * 60;
                    $counter = floor(time() / $timestep);
                    $counterBytes = pack('N*', 0) . pack('N*', $counter);
                    $idhash = Helper::base64DecodeUrlSafe($token);
                    $parts = explode(':', $idhash, 2);
                    [$userid, $clienthash] = $parts;
                    if (!$userid || !$clienthash) {
                        abort(403, NotificationContext::recipient(null)->text('bot.badUrl'));
                    }
                    $user = User::where('id', $userid)->select('token')->first();
                    if (!$user) {
                        abort(403, NotificationContext::recipient(null)->text('bot.badUrl'));
                    }
                    $usertoken = $user->token;
                    $hash = hash_hmac('sha1', $counterBytes, $usertoken, false);
                    if ($clienthash !== $hash) {
                        abort(403, NotificationContext::recipient(null)->text('bot.badUrl'));
                    }
                    Cache::put("totp_{$token}", $usertoken, $timestep);
                }
                $token = $usertoken;
                break;
            default:
                break;
        }
        $user = User::where('token', $token)->first();
        if (!$user) {
            abort(500, NotificationContext::recipient(null)->text('bot.missing'));
        }
        $recipient = NotificationContext::recipient($user->id);
        if ($user->telegram_id) {
            abort(500, $recipient->text('bot.alreadyLinked'));
        }
        $user->telegram_id = $message->chat_id;
        if (!$user->save()) {
            abort(500, $recipient->text('bot.error'));
        }
        $telegramService = $this->telegramService;
        $telegramService->sendMessage($message->chat_id, $recipient->text('bot.linked'));
    }
}
