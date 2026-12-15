<?php

namespace Database\Seeders;

use App\Models\Notice;
use App\Models\Order;
use App\Models\Plan;
use App\Models\ServerGroup;
use App\Models\Ticket;
use App\Models\TicketMessage;
use App\Models\User;
use App\Utils\Helper;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class LocalDemoSeeder extends Seeder
{
    private const GROUP = 'Local Demo';
    private const GIB = 1073741824;

    public function run()
    {
        $db = DB::connection();
        if (!app()->environment('local') || $db->getConfig('host') !== 'mysql'
            || $db->getDatabaseName() !== 'v2board') {
            throw new RuntimeException('Only for the local v2board Compose database.');
        }

        // The entire dataset is committed together. Preserve subsequent manual edits.
        if (ServerGroup::where('name', self::GROUP)->exists()) {
            $this->command->info('Local Demo already exists. No changes made.');
            return;
        }

        $password = bin2hex(random_bytes(16));
        $file = base_path('.local-demo.txt');
        if (file_exists($file)) {
            throw new RuntimeException('Existing .local-demo.txt preserved. Check the local database first.');
        }

        DB::transaction(function () use ($password, $file) {
            $group = ServerGroup::create(['name' => self::GROUP]);
            $plans = $this->createPlans($group);
            $users = $this->createUsersAndOrders($plans, $password);
            $this->createTickets($users);
            $this->createNotices();

            $login = "EMAIL={$users[0]->email}\nPASSWORD=$password\n";
            $handle = fopen($file, 'x');
            if (!$handle || fwrite($handle, $login) !== strlen($login)) {
                throw new RuntimeException('Could not save local demo login.');
            }
            fclose($handle);
        });
        $this->command->info('Local Demo created. See .local-demo.txt for the first user login.');
    }

    private function createPlans(ServerGroup $group): array
    {
        $plans = [];
        foreach ([['Basic', 30, 500], ['Premium', 100, 1000], ['Ultimate', 200, 1500]] as $i => $item) {
            [$name, $quota, $price] = $item;
            $plans[] = Plan::create([
                'group_id' => $group->id,
                'name' => "Demo $name",
                'transfer_enable' => $quota,
                'month_price' => $price,
                'content' => "پلن آزمایشی ماهانه با $quota گیگابایت حجم",
                'sort' => $i + 1,
                'show' => 1,
            ]);
        }
        return $plans;
    }

    private function createUsersAndOrders(array $plans, string $password): array
    {
        $users = [];
        for ($i = 1; $i <= 10; $i++) {
            $plan = $plans[($i - 1) % count($plans)];
            $completed = $i <= 8;
            $date = now()->subDays($i === 8 ? 35 : $i);
            $user = User::create([
                'email' => sprintf('demo%02d@example.com', $i),
                'password' => Hash::make($i === 1 ? $password : bin2hex(random_bytes(16))),
                'uuid' => Helper::guid(true),
                'token' => Helper::guid(),
                'remarks' => self::GROUP,
                'remind_expire' => 0,
                'remind_traffic' => 0,
                'created_at' => $date->copy()->subHour(),
                'plan_id' => $completed ? $plan->id : null,
                'group_id' => $completed ? $plan->group_id : null,
                // Plans store GiB. User quotas and traffic counters store bytes.
                'transfer_enable' => $completed ? $plan->transfer_enable * self::GIB : 0,
                'u' => $completed ? $i * self::GIB : 0,
                'd' => $completed ? 2 * $i * self::GIB : 0,
                'expired_at' => $completed ? $date->copy()->addMonthNoOverflow()->timestamp : 0,
            ]);
            $users[] = $user;
            Order::create([
                'user_id' => $user->id,
                'plan_id' => $plan->id,
                'trade_no' => sprintf('LOCAL-DEMO-%02d', $i),
                'period' => 'month_price',
                'type' => 1,
                'total_amount' => $plan->month_price,
                'status' => $completed ? 3 : 2,
                'paid_at' => $completed ? $date->timestamp : null,
                'created_at' => $date,
            ]);
        }
        return $users;
    }

    private function createTickets(array $users)
    {
        $samples = [
            ['بررسی مصرف', 'حجم مصرف‌شده را از کجا ببینم؟'],
            ['تمدید اشتراک', 'تاریخ پایان اشتراک بعد از تمدید چطور محاسبه می‌شود؟'],
            ['سوابق سفارش', 'سفارشم را در بخش سفارش‌ها پیدا کردم. ممنون.'],
        ];
        foreach ($samples as $i => [$subject, $message]) {
            $ticket = Ticket::create([
                'user_id' => $users[$i]->id,
                'subject' => "[Demo] $subject",
                'level' => $i,
                'status' => $i === 2 ? 1 : 0,
            ]);
            TicketMessage::create([
                'user_id' => $ticket->user_id,
                'ticket_id' => $ticket->id,
                'message' => $message,
            ]);
        }
    }

    private function createNotices()
    {
        foreach ([
            'خوش آمدید' => 'این محیط محلی است و همه سفارش‌های نمونه آزمایشی هستند.',
            'راهنمای پلن‌ها' => 'در بخش خرید اشتراک می‌توانید حجم و قیمت سه پلن نمونه را مقایسه کنید.',
        ] as $title => $content) {
            Notice::create(['title' => "[Demo] $title", 'content' => $content, 'show' => 1]);
        }
    }
}
