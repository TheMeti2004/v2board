<?php

namespace App\Services;

use App\Jobs\SendEmailJob;
use App\Models\User;
use App\Support\NotificationContext;
use App\Utils\CacheKey;
use Illuminate\Support\Facades\Cache;

class MailService
{
    /** Keep the existing queue envelope and send only scalars, never a user model or settings file. */
    public static function message(NotificationContext $recipient, string $email, string $kind, array $values = [], ?string $subject = null): array
    {
        $name = config('v2board.app_name', 'V2Board');
        $template = in_array($kind, ['ticket', 'test'], true) ? 'notify' : $kind;
        if ($kind === 'ticket') {
            $values['content'] = $recipient->text('ticketTopic') . "\n" . $values['topic']
                . "\n\n" . $recipient->text('ticketReply') . "\n" . $values['reply'];
            unset($values['topic'], $values['reply']);
        } elseif ($kind === 'test') {
            $values['content'] = $recipient->text('testBody', ['name' => $name]);
        }

        return [
            'email' => $email,
            'subject' => $subject ?? $recipient->text('subject.' . $kind, ['name' => $name]),
            'template_name' => $template,
            'template_value' => ['name' => $name, 'url' => config('v2board.app_url')] + $values,
            'presentation' => $recipient->snapshot(),
        ];
    }

    public static function broadcast($builder, string $subject, string $content, string $queue): void
    {
        foreach ($builder->cursor()->chunk(250) as $users) {
            $recipients = NotificationContext::batch($users->pluck('id')->all());
            foreach ($users as $user) {
                SendEmailJob::dispatch(self::message(
                    $recipients[$user->id], $user->email, 'notify', ['content' => $content], $subject
                ), $queue);
            }
        }
    }

    public function remindTraffic(User $user, ?NotificationContext $context = null)
    {
        if (!$user->remind_traffic) return;
        if (!$this->remindTrafficIsWarnValue($user->u, $user->d, $user->transfer_enable)) return;
        $flag = CacheKey::get('LAST_SEND_EMAIL_REMIND_TRAFFIC', $user->id);
        if (Cache::get($flag)) return;
        if (!Cache::put($flag, 1, 24 * 3600)) return;
        SendEmailJob::dispatch(self::message(
            $context ?? NotificationContext::recipient($user->id), $user->email, 'remindTraffic'
        ));
    }

    public function remindExpire(User $user, ?NotificationContext $context = null)
    {
        $now = now()->getTimestamp();
        if ($user->expired_at === null || $user->expired_at <= $now || $user->expired_at >= $now + 86400) return;
        SendEmailJob::dispatch(self::message(
            $context ?? NotificationContext::recipient($user->id), $user->email, 'remindExpire', ['expiresAt' => (int) $user->expired_at]
        ));
    }

    private function remindTrafficIsWarnValue($u, $d, $transfer_enable)
    {
        $ud = $u + $d;
        if (!$ud) return false;
        if (!$transfer_enable) return false;
        $percentage = ($ud / $transfer_enable) * 100;
        if ($percentage < 95) return false;
        if ($percentage >= 100) return false;
        return true;
    }
}
