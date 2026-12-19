<?php
// The pinned baseline uses native PHP date() and time() for reports. Only its
// namespaced calls without timestamps need a bridge to the frozen test clock.
namespace App\Http\Controllers\V1\Admin {
    if (in_array($mode, ['baseline', 'rollback'], true)) {
        function time() { return now()->getTimestamp(); }
        function date($format, $time = null) { return \date($format, $time ?? time()); }
    }
}
namespace App\Console\Commands {
    if (in_array($mode, ['baseline', 'rollback'], true)) {
        function date($format, $time = null) { return \date($format, $time ?? now()->getTimestamp()); }
    }
}
namespace App\Jobs {
    if (in_array($mode, ['baseline', 'rollback'], true)) {
        function date($format, $time = null) { return \date($format, $time ?? now()->getTimestamp()); }
    }
}
namespace App\Services {
    if (in_array($mode, ['baseline', 'rollback'], true)) {
        function time() { return now()->getTimestamp(); }
        function date($format, $time = null) { return \date($format, $time ?? now()->getTimestamp()); }
    }
}

namespace {
    use App\Http\Controllers\V1\Admin\StatController;
    use App\Jobs\StatServerJob;
    use App\Jobs\StatUserJob;
    use App\Models\Order;
    use App\Models\User;
    use App\Services\MailService;
    use App\Services\OrderService;
    use App\Services\StatisticalService;
    use App\Support\TrafficReset;
    use Illuminate\Http\Request;
    use Illuminate\Support\Carbon;
    use Illuminate\Support\Facades\Artisan;
    use Illuminate\Support\Facades\DB;
    use Illuminate\Support\Facades\Queue;
    use Illuminate\Support\Facades\Redis;

    calendarCheck(isset($zone, $mode) && in_array(DB::getDatabaseName(), ['fixture_ok', 'v2board'], true)
        && DB::table('v2_user')->count() === 1 && DB::table('v2_order')->count() === 0, 'disposable ledger');
    $ledger = [];
    $freeze = static fn (int $at) => Carbon::setTestNow(Carbon::createFromTimestamp($at, $zone));
    if ($mode === 'display') {
        app()->setLocale('fa-IR');
        config(['frontend.preferences.display' => true, 'frontend.preferences.language' => true,
            'v2board.panel_preferences.display' => ['timeZone' => $isUtc ? 'Asia/Tehran' : 'UTC', 'hourCycle' => 'h12']]);
        $policy = App\Support\PanelPreferences::forPanel('admin');
        calendarCheck($policy['operationalTimeZone'] === $zone && $policy['display']['timeZone'] !== $zone, 'display isolation');
    }

    DB::beginTransaction();
    try {
        $at = strtotime('2028-02-29 16:00 UTC');
        $freeze($at);
        $user = DB::table('v2_user')->where('id', 1);
        $plan = DB::table('v2_plan')->where('id', 1);
        DB::table('v2_plan')->insert(['id' => 1, 'name' => 'Calendar', 'group_id' => 1, 'month_price' => 200,
            'reset_traffic_method' => 0, 'transfer_enable' => 10, 'created_at' => 1, 'updated_at' => 1]);
        $user->update(['plan_id' => 1, 'u' => 37, 'd' => 11, 'expired_at' => strtotime('2029-01-01 UTC')]);
        $reset = static function () {
            calendarCheck(Artisan::call('reset:traffic') === 0 && !Redis::exists('traffic_reset_lock'), 'reset command');
        };
        $reset();
        $ledger['boundary'] = (int) $user->value('u');
        calendarCheck($ledger['boundary'] === ($isUtc ? 37 : 0), 'same instant, different operational date');

        // The last-day and anniversary rules are unchanged. Test exact and adjacent seconds.
        foreach ([
            [0, '2028-02-29 23:59:59', '2029-03-01', 1],
            [0, '2028-03-01 00:00:00', '2029-03-01', 0],
            [1, '2027-02-28', '2027-05-31', 0],
            [1, '2028-02-28', '2028-05-31', 1],
            [1, '2028-02-29', '2028-05-31', 0],
            [2, '2028-03-01', '2029-03-01', null],
            [3, '2028-01-01', '2029-03-01', 0],
            [4, '2027-02-28', '2032-02-29', 366],
            [4, '2028-02-29', '2032-02-29', 0],
            [1, '2027-02-01 00:00:00', '2027-02-25 23:59:59', null],
            [1, '2027-02-01 00:00:00', '2027-02-26 00:00:00', null],
            [1, '2027-02-01 00:00:00', '2027-02-26 00:00:01', null],
        ] as [$method, $when, $ends, $expected]) {
            $freeze(strtotime($when));
            $plan->update(['reset_traffic_method' => $method]);
            $user->update(['u' => 37, 'd' => 11, 'expired_at' => strtotime($ends)]);
            $days = TrafficReset::daysUntil($method, strtotime($ends), strtotime($when));
            calendarCheck($days === $expected, 'reset calendar ' . $when);
            $reset();
            $traffic = [(int) $user->value('u'), (int) $user->value('d')];
            calendarCheck($traffic === ($days === 0 ? [0, 0] : [37, 11]), 'reset result ' . $when);
            $ledger['resets'][] = [$days, $traffic];
        }

        $freeze($midnight + 600);
        $purchase = ['user_id' => 1, 'plan_id' => 1, 'period' => 'month_price', 'type' => 1, 'status' => 3];
        foreach ([-86401 => 11, -86400 => 20, -1 => 30, 0 => 40, 599 => 50, 600 => 60] as $delta => $amount) {
            DB::table('v2_order')->insert($purchase + ['trade_no' => "fixture-$amount", 'total_amount' => $amount,
                'created_at' => $midnight + $delta, 'paid_at' => $midnight + $delta, 'updated_at' => $midnight + $delta]);
            DB::table('v2_commission_log')->insert(['invite_user_id' => 2, 'user_id' => 1,
                'trade_no' => "fixture-$amount", 'order_amount' => $amount, 'get_amount' => intdiv($amount, 10),
                'created_at' => $midnight + $delta, 'updated_at' => $midnight + $delta]);
        }
        $today = (new StatisticalService())->generateStatData();
        $ledger['today'] = [$today['order_count'], (int) $today['order_total'], (int) $today['commission_total']];
        calendarCheck($ledger['today'] === [3, 150, 15], 'current calendar day');
        foreach ([1, 2] as $pass) {
            calendarCheck(Artisan::call('v2board:statistics') === 0, 'report command');
        }
        $record = DB::table('v2_stat')->sole();
        $ledger['report'] = [$record->record_at, $record->order_count, $record->order_total, $record->paid_count, $record->paid_total];
        calendarCheck($ledger['report'] === [$midnight - 86400, 2, 50, 2, 50], 'one previous day report');
        $data = (new StatController())->getOverride(Request::create('/'))['data'];
        $ledger['dashboard'] = [(int) $data['day_income'], (int) $data['month_income'], (int) $data['last_month_income']];
        calendarCheck($ledger['dashboard'] === [90, 90, 61], 'day and month boundaries');
        $ledger['commission'] = [$record->commission_count, $record->commission_total,
            (int) $data['commission_month_payout'], (int) $data['commission_last_month_payout']];
        calendarCheck($ledger['commission'] === [2, 5, 9, 6], 'commission boundaries');
        foreach ([StatUserJob::class => 'v2_stat_user', StatServerJob::class => 'v2_stat_server'] as $job => $table) {
            (new $job([1 => [11, 12]], ['id' => 1, 'rate' => 1], 'vmess'))->handle();
            $row = DB::table($table)->sole();
            $ledger[$table] = [$row->record_at, $row->u, $row->d];
            calendarCheck($ledger[$table] === [$midnight, 11, 12], 'traffic day');
        }

        $stats = new StatController();
        foreach (['User', 'Server'] as $name) {
            $today = $stats->{"get{$name}TodayRank"}()['data'];
            $yesterday = $stats->{"get{$name}LastRank"}()['data'];
            calendarCheck(count($today) === 1 && !$yesterday && $today[0]['u'] === 11 && $today[0]['d'] === 12,
                "$name traffic ranking");
            $ledger['ranks'][] = [$today[0]['total'], count($yesterday)];
        }
        $chart = $stats->getOrder(Request::create('/'))['data'];
        $ledger['chart'] = array_values(array_unique(array_column($chart, 'date')));
        calendarCheck($ledger['chart'] === ['02-29'], 'leap date in chart');

        $expires = strtotime('2028-01-31 00:01:02');
        $user->update(['auto_renewal' => 1, 'balance' => 500, 'expired_at' => $expires]);
        $freeze($expires - 172801);
        calendarCheck(Artisan::call('check:renewal') === 0 && $user->value('balance') === 500, 'outside 48 hours');
        $freeze($expires - 172800);
        calendarCheck(Artisan::call('check:renewal') === 0 && $user->value('balance') === 500, '48 hours excluded');
        $freeze($expires - 172799);
        foreach ([1, 2] as $pass) calendarCheck(Artisan::call('check:renewal') === 0, 'renewal pass');
        $renewed = DB::table('v2_order')->where('type', 2)->sole();
        $ledger['renewal'] = [$user->value('expired_at'), $user->value('balance'), $renewed->balance_amount,
            $renewed->total_amount, $renewed->status, DB::table('v2_order')->count()];
        calendarCheck($ledger['renewal'] === [strtotime('2028-03-02 00:01:02'), 300, 200, 0, 3, 7], 'one renewal debit');

        // Same UTC input: the Shanghai order crosses midnight, the UTC order does not.
        $freeze($at - 1);
        $user->update(['u' => 41, 'd' => 19, 'expired_at' => $at]);
        $order = Order::create(['trade_no' => 'manual', 'type' => 2, 'status' => 1, 'total_amount' => 200] + $purchase);
        foreach ([1, 2] as $pass) (new OrderService($order))->open();
        $ledger['paid'] = [$order->refresh()->status, $user->value('balance'), $user->value('expired_at'), $user->value('u')];
        calendarCheck($ledger['paid'] === [3, 300, strtotime($isUtc ? '2028-03-29 16:00 UTC' : '2028-03-31 16:00 UTC'),
            $isUtc ? 0 : 41], 'manual order applied once');

        $recipient = User::findOrFail(1);
        $recipient->expired_at = $expires;
        $mail = new MailService();
        Queue::fake();
        foreach ([86401, 86400, 86399, 1, 0, -1] as $seconds) {
            $freeze($expires - $seconds);
            $mail->remindExpire($recipient);
            $ledger['reminders'][] = Queue::pushed(App\Jobs\SendEmailJob::class)->count();
        }
        calendarCheck($ledger['reminders'] === [0, 0, 1, 2, 2, 2], 'open 24-hour reminder window');
    } finally {
        Carbon::setTestNow();
        DB::rollBack();
    }
}
