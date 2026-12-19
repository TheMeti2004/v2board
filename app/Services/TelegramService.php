<?php
namespace App\Services;

use App\Jobs\SendTelegramJob;
use App\Models\User;
use \Curl\Curl;
use App\Support\NotificationContext;
use Closure;

class TelegramService {
    protected $api;

    public function __construct($token = '')
    {
        $this->api = 'https://api.telegram.org/bot' . config('v2board.telegram_bot_token', $token) . '/';
    }

    public function sendMessage(int $chatId, string $text, string $parseMode = '')
    {
        if ($parseMode === 'markdown') {
            $text = str_replace('_', '\_', $text);
        }
        $this->request('sendMessage', [
            'chat_id' => $chatId,
            'text' => $text,
            'parse_mode' => $parseMode
        ]);
    }

    public function approveChatJoinRequest(int $chatId, int $userId)
    {
        $this->request('approveChatJoinRequest', [
            'chat_id' => $chatId,
            'user_id' => $userId
        ]);
    }

    public function declineChatJoinRequest(int $chatId, int $userId)
    {
        $this->request('declineChatJoinRequest', [
            'chat_id' => $chatId,
            'user_id' => $userId
        ]);
    }

    public function getMe()
    {
        return $this->request('getMe');
    }

    public function setWebhook(string $url)
    {
        $commands = $this->discoverCommands(base_path('app/Plugins/Telegram/Commands'));
        $this->setMyCommands($commands);
        return $this->request('setWebhook', [
            'url' => $url
        ]);
    }

    public function discoverCommands(string $directory): array
    {
        $commands = [];

        foreach (glob($directory . '/*.php') as $file) {
            $className = 'App\\Plugins\\Telegram\\Commands\\' . basename($file, '.php');

            if (!class_exists($className)) {
                require_once $file;
            }

            if (!class_exists($className)) {
                continue;
            }

            try {
                $ref = new \ReflectionClass($className);

                if (
                    $ref->hasProperty('command') &&
                    $ref->hasProperty('description')
                ) {
                    $commandProp = $ref->getProperty('command');
                    $descProp = $ref->getProperty('description');

                    $command = $commandProp->isStatic()
                        ? $commandProp->getValue()
                        : $ref->newInstanceWithoutConstructor()->command;

                    $description = $descProp->isStatic()
                        ? $descProp->getValue()
                        : $ref->newInstanceWithoutConstructor()->description;

                    if (str_starts_with($description, 'bot.')) {
                        $description = NotificationContext::recipient(null)->text($description);
                    }
                    $commands[] = [
                        'command' => $command,
                        'description' => $description,
                    ];
                }
            } catch (\ReflectionException $e) {
                continue;
            }
        }
        return $commands;
    }
    
    public function setMyCommands(array $commands)
    {
        $this->request('setMyCommands', [
            'commands' => json_encode($commands),
        ]);
    }

    private function request(string $method, array $params = [])
    {
        $curl = new Curl();
        $curl->get($this->api . $method . '?' . http_build_query($params));
        $response = $curl->response;
        $curl->close();
        if (empty($response->ok)) abort(500, NotificationContext::guest()->text('bot.error'));
        return $response;
    }

    /** Keep the ticket number on the first line for the Telegram reply command. */
    public static function ticketText(NotificationContext $recipient, int $id, string $topic, string $message, array $details = []): string
    {
        $lines = ['📮 ' . $recipient->text('bot.ticket') . " #$id", '———————————————'];
        if ($details) {
            $lines[] = $recipient->text('bot.email') . "\n" . $details['email'];
            $lines[] = $recipient->text('bot.location') . "\n" . ($details['location'] ?? $recipient->text('bot.unknown'));
            $lines[] = 'IP' . "\n" . $details['ip'];
            $lines[] = $recipient->text('bot.plan') . "\n" . ($details['plan'] ?? $recipient->text('bot.unknown'));
            $lines[] = $recipient->text('bot.traffic') . "\n" . $details['traffic'];
            $lines[] = $recipient->text('bot.transfer') . "\n" . $details['transfer'];
            $expiry = $details['expiresAt'] === null ? $recipient->text('bot.unlimited') : $recipient->instant($details['expiresAt']);
            $lines[] = $recipient->text('expiry') . "\n" . $expiry;
            $lines[] = $recipient->text('bot.balance') . "\n" . $details['balance'];
        }
        $lines[] = $recipient->text('ticketTopic') . "\n" . $topic;
        $lines[] = $recipient->text('bot.message') . "\n" . $message;
        return implode("\n", $lines);
    }

    public function sendMessageWithAdmin(string|Closure $message, $isStaff = false)
    {
        if (!config('v2board.telegram_bot_enable', 0)) return;
        $users = User::where(function ($query) use ($isStaff) {
            $query->where('is_admin', 1);
            if ($isStaff) {
                $query->orWhere('is_staff', 1);
            }
        })
            ->where('telegram_id', '!=', NULL)
            ->get();
        $contexts = $message instanceof Closure ? NotificationContext::batch($users->modelKeys(), 'admin') : [];
        foreach ($users as $user) {
            // Queue plain text so user-supplied punctuation and links survive Telegram parsing.
            if ($message instanceof Closure) {
                SendTelegramJob::dispatch($user->telegram_id, $message($contexts[$user->id]), '');
            } else {
                SendTelegramJob::dispatch($user->telegram_id, $message);
            }
        }
    }
}
