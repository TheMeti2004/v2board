<?php

namespace App\Console\Commands;

use App\Services\MailService;
use App\Support\NotificationContext;
use Illuminate\Console\Command;
use App\Models\User;

class SendRemindMail extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'send:remindMail';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = '发送提醒邮件';

    /**
     * Create a new command instance.
     *
     * @return void
     */
    public function __construct()
    {
        parent::__construct();
    }

    /**
     * Execute the console command.
     *
     * @return mixed
     */
    public function handle()
    {
        $mailService = new MailService();
        User::query()->chunkById(250, function ($users) use ($mailService) {
            $contexts = NotificationContext::batch($users->modelKeys());
            foreach ($users as $user) {
                if ($user->remind_expire) $mailService->remindExpire($user, $contexts[$user->id]);
                if (($user->expired_at === null || $user->expired_at >= time()) && $user->remind_traffic) {
                    $mailService->remindTraffic($user, $contexts[$user->id]);
                }
            }
        });
    }
}
