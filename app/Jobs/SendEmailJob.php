<?php

namespace App\Jobs;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use App\Support\PanelMail;
use App\Support\NotificationContext;
use Illuminate\Support\Sleep;
use App\Models\MailLog;

class SendEmailJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;
    protected $params;

    public $tries = 3;
    public $timeout = 10;
    /**
     * Create a new job instance.
     *
     * @return void
     */
    public function __construct($params, $queue = 'send_email')
    {
        $this->onQueue($queue);
        $this->params = $params;
    }

    /**
     * Execute the job.
     *
     * @return void
     */
    public function handle()
    {
        $params = $this->params;
        $email = $params['email'];
        $subject = $params['subject'];
        $params['template_name'] = 'mail.' . config('v2board.email_template', 'default') . '.' . $params['template_name'];
        $context = NotificationContext::restore($params['presentation'] ?? null);
        $previous = app()->getLocale();
        $smtp = [];
        try {
            app()->setLocale($context->locale);
            $values = $params['template_value'];
            if (isset($values['expiresAt'])) {
                $values['expiry'] = $context->instant((int) $values['expiresAt']);
            }
            $smtp = PanelMail::settings();
            Sleep::for(2)->seconds();
            PanelMail::send(
                $smtp,
                $params['template_name'],
                $values,
                function ($message) use ($email, $subject) {
                    $message->to($email)->subject($subject);
                }
            );
        } catch (\Exception $e) {
            $error = 'Email delivery failed';
        } finally {
            app()->setLocale($previous);
        }

        $log = [
            'email' => $params['email'],
            'subject' => $params['subject'],
            'template_name' => $params['template_name'],
            'error' => $error ?? null
        ];

        MailLog::create($log);
        $log['config'] = array_intersect_key($smtp, array_flip(['host', 'port', 'encryption', 'username']));
        return $log;
    }
}
