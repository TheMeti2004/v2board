<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\Admin\ConfigController;
use App\Jobs\SendEmailJob;
use App\Jobs\SendTelegramJob;
use App\Models\User;
use App\Services\MailService;
use App\Services\TelegramService;
use App\Services\TicketService;
use App\Support\NotificationContext;
use App\Utils\CacheKey;
use Illuminate\Http\Request;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Sleep;
use Tests\TestCase;

final class NotificationTest extends TestCase
{
    private const LOCALES = ['fa-IR', 'ru-RU', 'zh-CN', 'en-US'];
    private const LINK = 'https://panel.example.test/#/login?token=Example_123&from=message';
    private const ADDRESS = 'reader@example.test';
    private const EXPIRES = 1797627600;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'notifications',
            'database.connections.notifications' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'cache.default' => 'array',
            'mail.default' => 'array',
            'frontend.preferences' => ['account' => true, 'language' => true, 'display' => true],
            'v2board' => ['app_name' => 'Site & Co', 'app_url' => 'https://panel.example.test',
                'panel_preferences' => ['user' => ['default' => 'zh-CN'], 'admin' => ['default' => 'ru-RU'],
                    'display' => ['timeZone' => 'Asia/Shanghai', 'dateFormat' => 'MDY', 'hourCycle' => 'h23']]],
        ]);
        Sleep::fake();
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, email TEXT, is_admin INTEGER, is_staff INTEGER, telegram_id INTEGER,
            remind_expire INTEGER, remind_traffic INTEGER, expired_at INTEGER, u INTEGER DEFAULT 0, d INTEGER DEFAULT 0,
            transfer_enable INTEGER DEFAULT 100)');
        DB::statement('CREATE TABLE v2_mail_log (id INTEGER PRIMARY KEY, email TEXT, subject TEXT, template_name TEXT,
            error TEXT, created_at INTEGER, updated_at INTEGER)');
        DB::table('v2_user')->insert([
            ['id' => 1, 'email' => self::ADDRESS, 'is_admin' => 1, 'is_staff' => 0, 'telegram_id' => 101],
            ['id' => 2, 'email' => 'other@example.test', 'is_admin' => 0, 'is_staff' => 1, 'telegram_id' => 102],
        ]);
    }

    private function install(): void
    {
        DB::statement('CREATE TABLE v2_user_preference (user_id INTEGER, panel TEXT, preferences TEXT, PRIMARY KEY (user_id, panel))');
        $this->prefer(1, 'user', 'fa-IR', 'Asia/Tehran');
        $this->prefer(1, 'admin', 'ru-RU', 'Europe/Berlin');
        $this->prefer(2, 'user', 'en-US', 'UTC');
        $this->prefer(2, 'admin', 'zh-CN', 'Asia/Shanghai');
    }

    private function prefer(int $id, string $panel, ?string $locale, ?string $zone): void
    {
        DB::table('v2_user_preference')->updateOrInsert(['user_id' => $id, 'panel' => $panel], [
            'preferences' => json_encode(['language' => $locale, 'display' => [
                'timeZone' => $zone, 'dateFormat' => 'DMY', 'hourCycle' => 'h12',
            ]], JSON_THROW_ON_ERROR),
        ]);
    }

    private function deliver(SendEmailJob $job): string
    {
        $transport = Mail::mailer()->getSymfonyTransport();
        $count = $transport->messages()->count();
        $before = [app()->getLocale(), date_default_timezone_get()];
        $log = $job->handle();
        $this->assertNull($log['error']);
        $this->assertSame($before, [app()->getLocale(), date_default_timezone_get()]);
        $this->assertCount($count + 1, $transport->messages());
        $sent = $transport->messages()->last()->getOriginalMessage();
        $this->assertSame($log['email'], $sent->getTo()[0]->getAddress());
        $this->assertSame($log['subject'], $sent->getSubject());
        $this->assertSame($log['subject'], DB::table('v2_mail_log')->orderByDesc('id')->value('subject'));
        return $sent->getHtmlBody();
    }

    public function test_both_template_families_render_all_languages_without_changing_user_text(): void
    {
        $this->install();
        $original = Arr::dot(trans('notifications', [], 'en-US'));
        foreach (self::LOCALES as $locale) {
            $catalog = Arr::dot(trans('notifications', [], $locale));
            $this->assertSame(array_keys($original), array_keys($catalog));
            foreach ($original as $key => $english) {
                preg_match_all('/:[a-z_]+/', $english, $expected);
                preg_match_all('/:[a-z_]+/', $catalog[$key], $actual);
                $this->assertEqualsCanonicalizing($expected[0], $actual[0], "$locale $key");
                $this->assertNotSame('', $catalog[$key]);
            }
        }
        foreach (['default', 'classic'] as $family) {
            config(['v2board.email_template' => $family]);
            foreach (self::LOCALES as $locale) {
                $this->prefer(1, 'user', $locale, 'Asia/Tehran');
                $context = NotificationContext::recipient(1);
                $this->assertSame($locale, $context->locale);
                foreach ([
                    'verify' => ['code' => '012345', 'expiresAt' => self::EXPIRES],
                    'mailLogin' => ['link' => self::LINK],
                    'remindTraffic' => [],
                    'remindExpire' => ['expiresAt' => self::EXPIRES],
                    'ticket' => ['topic' => 'My <b>topic</b> فارسی', 'reply' => "A & B\n中文 :name"],
                    'test' => [],
                ] as $kind => $values) {
                    $params = MailService::message($context, self::ADDRESS, $kind, $values);
                    $this->assertStringContainsString('Site & Co', $params['subject']);
                    $this->assertStringNotContainsString('notifications.', $params['subject']);
                    $this->assertSame(trans("notifications.subject.$kind", ['name' => 'Site & Co'], $locale), $params['subject']);
                    $html = $this->deliver(unserialize(serialize(new SendEmailJob($params))));
                    $dir = $locale === 'fa-IR' ? 'rtl' : 'ltr';
                    $this->assertStringContainsString("lang=\"$locale\" dir=\"$dir\"", $html);
                    $this->assertStringContainsString('href="https://panel.example.test"', $html);
                    $this->assertStringContainsString(trans('notifications.greeting', [], $locale), $html);
                    $this->assertStringNotContainsString('notifications.', $html);
                    if (isset($values['expiresAt'])) {
                        $this->assertStringContainsString('19-12-2026 12:30:00 AM Asia/Tehran (+03:30)', $html);
                    }
                    if ($kind === 'verify') $this->assertStringContainsString('012345', $html);
                    if ($kind === 'mailLogin') $this->assertStringContainsString('href="' . e(self::LINK) . '"', $html);
                    if ($kind === 'remindTraffic') $this->assertStringContainsString($locale === 'fa-IR' ? '۹۵٪' : '95%', $html);
                    if ($kind === 'ticket') {
                        $this->assertStringContainsString(e($values['topic']), $html);
                        $this->assertStringContainsString('A &amp; B', $html);
                        $this->assertStringContainsString('中文 :name', $html);
                        $this->assertStringContainsString(trans('notifications.ticketReply', [], $locale), $html);
                    }
                }
            }
        }
        $this->assertSame(48, DB::table('v2_mail_log')->count());
    }

    public function test_missing_table_site_reset_disabled_features_and_disallowed_choices(): void
    {
        $this->assertSame('zh-CN', NotificationContext::recipient(1)->locale);
        $this->install();
        $this->assertSame('ru-RU', NotificationContext::recipient(1, 'admin')->locale);
        $this->assertSame('fa-IR', NotificationContext::recipient(1)->locale);
        $this->prefer(1, 'user', null, null);
        $this->assertSame('zh-CN', NotificationContext::recipient(1)->locale);
        $this->assertSame('Asia/Shanghai', NotificationContext::recipient(1)->timeZone);
        $this->prefer(1, 'user', 'fa-IR', 'invalid');
        config(['v2board.panel_preferences.user.enabled' => ['en-US', 'zh-CN']]);
        $this->assertSame('zh-CN', NotificationContext::recipient(1)->locale);
        $this->assertSame('Asia/Shanghai', NotificationContext::recipient(1)->timeZone);
        config(['frontend.preferences.account' => false]);
        $this->assertSame('MDY', NotificationContext::recipient(1)->dateFormat);
        config(['frontend.preferences.display' => false, 'v2board.panel_preferences.user.default' => 'ru-RU']);
        $this->assertSame('en-US', NotificationContext::recipient(1)->locale);
        $this->assertSame('UTC', NotificationContext::recipient(1)->timeZone);
        $ny = NotificationContext::restore(['locale' => 'en-US', 'timeZone' => 'America/New_York']);
        $this->assertSame('2026-11-01 01:30:00 America/New_York (-04:00)', $ny->instant(1793511000));
        $this->assertSame('2026-11-01 01:30:00 America/New_York (-05:00)', $ny->instant(1793514600));
    }

    public function test_guest_verification_uses_validated_request_and_keeps_original_code(): void
    {
        $this->install();
        Queue::fake();
        $this->postJson('/api/v1/passport/comm/sendEmailVerify', ['email' => self::ADDRESS, 'isforget' => 1], [
            'X-V2Board-Panel' => 'user', 'Content-Language' => 'ru-RU',
        ])->assertOk()->assertHeader('Content-Language', 'ru-RU');
        $code = Cache::get(CacheKey::get('EMAIL_VERIFY_CODE', self::ADDRESS));
        $this->assertMatchesRegularExpression('/^\d{6}$/D', $code);
        Queue::assertPushed(SendEmailJob::class, 1);
        $html = $this->deliver(Queue::pushed(SendEmailJob::class)->first());
        $this->assertStringContainsString('lang="ru-RU"', $html);
        $this->assertStringContainsString($code, $html);
        $this->assertStringContainsString('Asia/Shanghai', $html);
        $this->assertStringNotContainsString('Tehran', $html);
        $this->postJson('/api/v1/passport/comm/sendEmailVerify', ['email' => 'new@example.test'], [
            'X-V2Board-Panel' => 'user', 'Content-Language' => 'invalid',
        ])->assertOk()->assertHeader('Content-Language', 'zh-CN');
        $html = $this->deliver(Queue::pushed(SendEmailJob::class)->last());
        $this->assertStringContainsString('lang="zh-CN"', $html);
    }

    public function test_reminders_and_ticket_use_the_recipient_even_after_settings_change(): void
    {
        $this->install();
        Queue::fake();
        $user = User::findOrFail(1);
        $expiry = time() + 1800;
        $user->forceFill(['remind_traffic' => true, 'transfer_enable' => 100, 'u' => 10, 'd' => 84, 'expired_at' => $expiry]);
        $mail = new MailService();
        $mail->remindTraffic($user);
        Queue::assertNothingPushed();
        $user->d = 85;
        $mail->remindTraffic($user);
        $mail->remindTraffic($user);
        $mail->remindExpire($user);
        DB::statement('CREATE TABLE v2_ticket (id INTEGER PRIMARY KEY, user_id INTEGER, subject TEXT, reply_status INTEGER,
            status INTEGER, created_at INTEGER, updated_at INTEGER)');
        DB::statement('CREATE TABLE v2_ticket_message (id INTEGER PRIMARY KEY, user_id INTEGER, ticket_id INTEGER,
            message TEXT, created_at INTEGER, updated_at INTEGER)');
        DB::table('v2_ticket')->insert(['id' => 9, 'user_id' => 1, 'subject' => 'Original subject']);
        (new TicketService())->replyByAdmin(9, 'Reply :name & <text>', 2);
        Queue::assertPushed(SendEmailJob::class, 3);

        $expected = NotificationContext::recipient(1)->instant($expiry);
        $this->prefer(1, 'user', 'en-US', 'UTC');
        config(['v2board.panel_preferences.user.enabled' => ['en-US'], 'frontend.preferences.account' => false]);
        app()->setLocale('ru-RU');
        foreach (Queue::pushed(SendEmailJob::class) as $index => $job) {
            $html = $this->deliver($job);
            $this->assertStringContainsString('lang="fa-IR"', $html);
            $this->assertStringContainsString(['۹۵٪', $expected, 'Reply :name &amp; &lt;text&gt;'][$index], $html);
        }
    }

    public function test_admin_test_mail_uses_private_choice_or_current_ui_and_localizes_only_the_public_failure(): void
    {
        $request = Request::create('/test', 'POST', ['user' => ['id' => 1, 'email' => self::ADDRESS]]);
        app()->setLocale('fa-IR');
        $controller = new ConfigController();
        $controller->testSendMail($request);
        $inbox = Mail::mailer()->getSymfonyTransport();
        $this->assertStringContainsString('lang="fa-IR"', $inbox->messages()->last()->getOriginalMessage()->getHtmlBody());
        $this->install();
        $controller->testSendMail($request);
        $this->assertStringContainsString('lang="ru-RU"', $inbox->messages()->last()->getOriginalMessage()->getHtmlBody());
        $this->prefer(1, 'admin', null, null);
        $this->assertSame('ru-RU', NotificationContext::recipient(1, 'admin', 'fa-IR')->locale);
        Event::listen(MessageSending::class, function () { throw new \RuntimeException('fixture-only-private'); });
        $response = $controller->testSendMail($request);
        $this->assertSame('fa-IR', app()->getLocale());
        $this->assertSame('ارسال ایمیل ناموفق بود', json_decode($response->getContent())->log->error);
        $this->assertStringNotContainsString('fixture-only-private', $response->getContent());
        $this->assertSame('Email delivery failed', DB::table('v2_mail_log')->orderByDesc('id')->value('error'));
        $this->assertCount(2, $inbox->messages());
    }

    public function test_expiry_reminders_use_elapsed_seconds_even_across_a_clock_change(): void
    {
        $this->install();
        $this->prefer(1, 'user', 'fa-IR', 'Europe/Berlin');
        $recipient = User::findOrFail(1);
        $recipient->expired_at = strtotime('2028-03-26 12:00:00 Europe/Berlin');
        $mail = new MailService();
        foreach ([86401 => 0, 86400 => 0, 86399 => 1, 1 => 1, 0 => 0, -1 => 0] as $seconds => $expected) {
            Queue::fake();
            $this->travelTo(now()->setTimestamp($recipient->expired_at - $seconds), function () use ($recipient, $mail, $expected) {
                $mail->remindExpire($recipient);
                $this->assertCount($expected, Queue::pushed(SendEmailJob::class));
            });
        }
    }

    public function test_scheduled_reminders_keep_their_owners_across_batches(): void
    {
        $this->install();
        Queue::fake();
        $expiry = time() + 1800;
        DB::table('v2_user')->where('id', 1)->update(['remind_expire' => 1, 'expired_at' => $expiry]);
        foreach (array_chunk(range(3, 250), 50) as $ids) {
            DB::table('v2_user')->insert(array_map(fn ($id) => ['id' => $id, 'email' => "reader$id@example.test"], $ids));
        }
        DB::table('v2_user')->insert(['id' => 251, 'email' => 'last@example.test', 'remind_traffic' => 1,
            'u' => 11, 'd' => 85, 'transfer_enable' => 100]);
        $this->prefer(251, 'user', 'ru-RU', 'Europe/Berlin');
        $this->artisan('send:remindMail')->assertSuccessful();
        Queue::assertPushed(SendEmailJob::class, 2);
        $jobs = Queue::pushed(SendEmailJob::class);
        $this->assertStringContainsString('lang="fa-IR"', $this->deliver($jobs->first()));
        $this->assertStringContainsString('lang="ru-RU"', $this->deliver($jobs->last()));
    }

    public function test_telegram_commands_use_the_linked_account_without_sending_anything(): void
    {
        $this->install();
        $bot = new class extends TelegramService {
            public array $messages = [];
            public function sendMessage(int $chatId, string $text, string $parseMode = '')
            {
                $this->messages[$chatId] = $text;
            }
        };
        $commands = $bot->discoverCommands(base_path('app/Plugins/Telegram/Commands'));
        $this->assertContains('查询流量使用情况', array_column($commands, 'description'));
        $traffic = new \App\Plugins\Telegram\Commands\Traffic();
        $traffic->telegramService = $bot;
        foreach ([101, 102, 103] as $id) {
            $traffic->handle((object) ['is_private' => true, 'chat_id' => $id]);
        }
        $this->assertStringContainsString('آپلود / دانلود', $bot->messages[101]);
        $this->assertStringContainsString('Upload / download', $bot->messages[102]);
        $this->assertSame('请先绑定账号。', $bot->messages[103]);
    }

    public function test_bulk_mail_and_telegram_fan_out_without_sharing_personal_settings(): void
    {
        $this->install();
        Queue::fake();
        $subject = 'Original :name & 123';
        MailService::broadcast(User::orderBy('id'), $subject, 'Example :name <tag>', 'send_email_mass');
        Queue::assertPushed(SendEmailJob::class, 2);
        foreach (Queue::pushed(SendEmailJob::class) as $index => $job) {
            $this->assertSame('send_email_mass', $job->queue);
            $html = $this->deliver($job);
            $this->assertStringContainsString($index ? 'lang="en-US"' : 'lang="fa-IR"', $html);
            $this->assertStringContainsString('Example :name &lt;tag&gt;', $html);
            $this->assertSame($subject, DB::table('v2_mail_log')->orderByDesc('id')->value('subject'));
        }

        config(['v2board.telegram_bot_enable' => 1]);
        $details = ['email' => self::ADDRESS, 'ip' => '192.0.2.1', 'plan' => 'My_Plan', 'location' => null,
            'traffic' => '100 / 20', 'transfer' => '60 / 20', 'balance' => '10 / 5', 'expiresAt' => self::EXPIRES];
        (new TelegramService())->sendMessageWithAdmin(fn ($recipient) =>
            TelegramService::ticketText($recipient, 42, 'Original <topic>', 'Text :id _ *', $details), true
        );
        Queue::assertPushed(SendTelegramJob::class, 2);
        foreach (Queue::pushed(SendTelegramJob::class) as $job) {
            $queued = unserialize(serialize($job));
            $data = (fn () => [$this->telegramId, $this->text, $this->parseMode])->call($queued);
            [$id, $text, $mode] = $data;
            $this->assertSame('', $mode);
            $this->assertStringContainsString($id === 101 ? 'Обращение #42' : '工单 #42', $text);
            $this->assertStringContainsString($id === 101 ? 'Europe/Berlin' : 'Asia/Shanghai', $text);
            $this->assertStringContainsString('Text :id _ *', $text);
            $this->assertStringContainsString('Original <topic>', $text);
            $this->assertStringContainsString('My_Plan', $text);
        }
    }
}
