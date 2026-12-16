<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Models\User;
use App\Services\OrderService;
use App\Services\PlanService;
use App\Services\ServerService;
use App\Services\UserService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SubscriptionCalendarTest extends TestCase
{
    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public static function terms(): array
    {
        return [
            'common February' => ['month_price', '2027-01-31', '2027-03-03'],
            'leap February' => ['month_price', '2028-01-31', '2028-03-02'],
            'quarter' => ['quarter_price', '2027-01-31', '2027-05-01'],
            'half year' => ['half_year_price', '2027-08-31', '2028-03-02'],
            'leap anniversary' => ['year_price', '2028-02-29', '2029-03-01'],
            'two years' => ['two_year_price', '2028-02-29', '2030-03-01'],
            'three years' => ['three_year_price', '2028-02-29', '2031-03-01'],
        ];
    }

    /** @dataProvider terms */
    #[DataProvider('terms')]
    public function test_period_end_uses_the_local_calendar(string $period, string $start, string $end): void
    {
        // The UTC date differs from the panel date at this time in Asia/Shanghai.
        $this->assertSame(strtotime("$end 00:01:02"), OrderService::periodEnd($period, strtotime("$start 00:01:02")));
    }

    public static function resets(): array
    {
        return [
            'month end' => [0, '2027-01-31 23:59:59', '2027-11-30', 1],
            'midnight' => [0, '2027-02-01 00:00:00', '2027-11-30', 0],
            'February 28' => [1, '2027-02-28 00:00:00', '2027-05-31', 0],
            'February 29' => [1, '2028-02-28 00:00:00', '2028-05-31', 1],
            'short next month' => [1, '2028-01-31 15:00:00', '2028-07-30', 29],
            'last month' => [1, '2028-01-31 00:00:00', '2028-01-31 23:00:00', null],
            'disabled' => [2, '2027-01-01', '2028-02-01', null],
            'new year eve' => [3, '2027-12-31 23:59:59', '2029-03-10', 1],
            'new year' => [3, '2028-01-01', '2029-03-10', 0],
            'annual date' => [4, '2027-05-01', '2028-05-01', 0],
            'next leap anniversary' => [4, '2027-02-28', '2032-02-29', 366],
            'expired' => [0, '2027-01-01', '2027-01-01', null],
            'no expiry' => [0, '2027-01-01', null, null],
        ];
    }

    /** @dataProvider resets */
    #[DataProvider('resets')]
    public function test_reset_day_counts_calendar_dates(int $method, string $now, ?string $end, ?int $days): void
    {
        Carbon::setTestNow($now);
        // Avoid Eloquent's cached column list from other tests' partial SQLite schemas.
        $user = new User();
        $user->expired_at = $end ? strtotime($end) : null;
        $plan = new Plan();
        $plan->reset_traffic_method = $method;
        $user->plan = $plan;
        $this->assertSame($days, (new UserService())->getResetDay($user));
        $plan->reset_traffic_method = null;
        config(['v2board.reset_traffic_method' => $method]);
        $this->assertSame($days, (new UserService())->getResetDay($user));
    }

    public function test_plan_capacity_and_node_lists_expire_at_the_same_second_as_the_panel(): void
    {
        Carbon::setTestNow('2028-03-01 00:00:00');
        $now = now()->getTimestamp();
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, uuid TEXT, plan_id INTEGER, group_id INTEGER,
            expired_at INTEGER, banned INTEGER, device_limit INTEGER, speed_limit INTEGER,
            u INTEGER DEFAULT 0, d INTEGER DEFAULT 0, transfer_enable INTEGER)');
        foreach ([$now - 1, $now, $now + 1, null] as $i => $expiry) {
            DB::table('v2_user')->insert(['id' => $i + 1, 'plan_id' => 1, 'group_id' => 1, 'expired_at' => $expiry,
                'device_limit' => 1, 'banned' => 0, 'transfer_enable' => 100]);
        }
        $service = new UserService();
        foreach (User::all() as $user) {
            $this->assertSame($user->id > 2, $service->isAvailable($user));
        }
        $this->assertSame(2, PlanService::countActiveUsers()[1]->count);
        $this->assertSame([3, 4], $service->getAvailableUsers()->modelKeys());
        $this->assertSame([3, 4], $service->getDeviceLimitedUsers()->modelKeys());
        $this->assertSame([3, 4], (new ServerService())->getAvailableUsers([1])->modelKeys());
    }
}
