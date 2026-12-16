<?php

namespace App\Support;

use Illuminate\Support\Facades\Mail;

final class PanelMail
{
    /** Swift reads encryption. Symfony Mailer uses a scheme and TLS options. */
    public static function smtp(array $settings): array
    {
        $mode = strtolower(trim((string) $settings['encryption']));
        $implicit = $mode === 'ssl' || $mode === 'smtps' || (int) $settings['port'] === 465;
        $settings['encryption'] = $implicit ? 'ssl' : ($mode === 'starttls' ? 'tls' : $mode);
        $settings['scheme'] = $implicit ? 'smtps' : 'smtp';
        $settings['require_tls'] = $settings['encryption'] === 'tls';
        return $settings;
    }

    /** Return the resolved SMTP settings for this message only. */
    public static function settings(): array
    {
        $smtp = config('mail.mailers.smtp');
        if (!config('v2board.email_host')) return $smtp;

        $smtp['host'] = config('v2board.email_host');
        $smtp['port'] = config('v2board.email_port') ?: $smtp['port'];
        $smtp['encryption'] = config('v2board.email_encryption', $smtp['encryption']);
        // Credentials belong to the selected host, never to a previous profile.
        $smtp['username'] = config('v2board.email_username');
        $smtp['password'] = config('v2board.email_password');
        $smtp['from'] = [
            'address' => config('v2board.email_from_address') ?: config('mail.from.address'),
            'name' => config('v2board.app_name', 'V2Board'),
        ];
        return self::smtp($smtp);
    }

    public static function send(array $smtp, string $view, array $data, callable $message): void
    {
        // Respect non-SMTP drivers, including the local log and test array mailers.
        if (config('mail.default') !== 'smtp') {
            Mail::mailer()->send($view, $data, $message);
            return;
        }

        // Named mailers are cached by long-running workers. Keep the application
        // default untouched and discard the per-message mailer even on failure.
        $original = config('mail.mailers');
        config(['mail.mailers.v2board' => $smtp]);
        try {
            Mail::mailer('v2board')->send($view, $data, $message);
        } finally {
            Mail::purge('v2board');
            config(['mail.mailers' => $original]);
        }
    }
}
