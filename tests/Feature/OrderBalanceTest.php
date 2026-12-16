<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\User\OrderController;
use App\Jobs\OrderHandleJob;
use App\Models\Order;
use App\Services\OrderService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

// Only loaded by PHPUnit. Return the computed invoice instead of contacting a gateway.
class InvoiceStub
{
    public function __construct($config) {}

    public function pay($order)
    {
        return ['type' => 1, 'data' => $order['return_url'] . '?amount=' . $order['total_amount']];
    }
}

class OrderBalanceTest extends TestCase
{
    private $buyer = ['user' => ['id' => 1]];
    private $purchase = ['plan_id' => 1, 'period' => 'month_price'];

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        if (!class_exists('App\Payments\InvoiceStub', false)) {
            class_alias(InvoiceStub::class, 'App\Payments\InvoiceStub');
        }
        config([
            'database.default' => 'wallet_test',
            'database.connections.wallet_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'frontend.user' => 'preview',
            'v2board.deposit_bounus' => [],
            'v2board.new_order_event_id' => 0,
            'v2board.renew_order_event_id' => 0,
        ]);
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, balance INTEGER DEFAULT 0, plan_id INTEGER,
            group_id INTEGER, transfer_enable INTEGER, expired_at INTEGER, speed_limit INTEGER, device_limit INTEGER, discount INTEGER,
            u INTEGER DEFAULT 0, d INTEGER DEFAULT 0, updated_at INTEGER)');
        DB::statement('CREATE TABLE v2_plan (id INTEGER PRIMARY KEY, month_price INTEGER, reset_price INTEGER,
            transfer_enable INTEGER, group_id INTEGER, show INTEGER, renew INTEGER)');
        DB::statement('CREATE TABLE v2_order (id INTEGER PRIMARY KEY, trade_no TEXT UNIQUE, user_id INTEGER,
            plan_id INTEGER, type INTEGER, period TEXT, status INTEGER DEFAULT 0, total_amount INTEGER,
            balance_amount INTEGER, coupon_id INTEGER, discount_amount INTEGER, invite_user_id INTEGER,
            handling_amount INTEGER, payment_id INTEGER, paid_at INTEGER, callback_no TEXT, created_at INTEGER, updated_at INTEGER)');
        DB::statement('CREATE TABLE v2_payment (id INTEGER PRIMARY KEY, payment TEXT, enable INTEGER, config TEXT,
            uuid TEXT, notify_domain TEXT, handling_fee_percent REAL, handling_fee_fixed INTEGER)');
        DB::statement('CREATE TABLE v2_coupon (id INTEGER PRIMARY KEY, code TEXT, type INTEGER, value INTEGER,
            show INTEGER, started_at INTEGER, ended_at INTEGER)');
        DB::table('v2_plan')->insert(['id' => 1, 'month_price' => 1000, 'reset_price' => 200,
            'transfer_enable' => 10, 'group_id' => 1, 'show' => 1, 'renew' => 1]);
        DB::table('v2_user')->insert(['id' => 1]);
        foreach (['save', 'checkout', 'cancel', 'detail'] as $action) {
            $this->app['router']->post('/_test/' . $action, [OrderController::class, $action]);
        }
    }

    private function saveOrder(array $fields): Order
    {
        $response = $this->postJson('/_test/save', $this->buyer + $fields)->assertOk();
        return Order::where('trade_no', $response->json('data'))->firstOrFail();
    }

    public function test_partial_balance_fee_and_single_refund(): void
    {
        DB::table('v2_user')->update(['balance' => 300]);
        DB::table('v2_payment')->insert(['id' => 1, 'payment' => 'InvoiceStub', 'enable' => 1,
            'uuid' => 'demo', 'handling_fee_percent' => 2.5, 'handling_fee_fixed' => 50, 'config' => '{}']);
        $order = $this->saveOrder($this->purchase);
        $this->assertSame([1, 300, 700], [$order->type, $order->balance_amount, $order->total_amount]);
        $this->assertSame(0, DB::table('v2_user')->value('balance'));
        $this->postJson('/_test/save', $this->buyer + $this->purchase)->assertStatus(500);
        $this->assertSame(1, Order::count());
        $body = $this->buyer + ['trade_no' => $order->trade_no, 'method' => 1];
        $invoice = $this->postJson('/_test/checkout?ui=preview', $body)->assertOk()->json('data');
        $this->assertSame('ui=preview', parse_url($invoice, PHP_URL_QUERY));
        $this->assertSame('/order/' . $order->trade_no . '?amount=768', parse_url($invoice, PHP_URL_FRAGMENT));
        $this->assertSame(68, $order->fresh()->handling_amount);
        $this->postJson('/_test/cancel', $body)->assertOk();
        $this->postJson('/_test/cancel', $body)->assertStatus(500);
        $this->assertSame(2, $order->fresh()->status);
        $this->assertSame(300, DB::table('v2_user')->value('balance'));
        Queue::assertNothingPushed();
    }

    public function test_late_payment_cannot_reopen_a_cancelled_order_or_spend_the_refund(): void
    {
        DB::table('v2_user')->update(['balance' => 300]);
        $order = $this->saveOrder($this->purchase);
        $payment = new OrderService($order->fresh());
        $this->assertTrue((new OrderService($order))->cancel());
        $this->assertFalse($payment->paid('late-receipt'));
        $order->refresh();
        $this->assertSame([2, null, null], [$order->status, $order->callback_no, $order->paid_at]);
        $this->assertSame(300, DB::table('v2_user')->value('balance'));
        Queue::assertNothingPushed();
    }

    public function test_only_one_pending_reader_can_claim_the_payment(): void
    {
        DB::table('v2_user')->update(['balance' => 300]);
        $order = $this->saveOrder($this->purchase);
        $second = new OrderService($order->fresh());
        $this->assertTrue((new OrderService($order))->paid('first-receipt'));
        $this->assertFalse($second->paid('second-receipt'));
        $this->assertFalse($second->cancel());
        $order->refresh();
        $this->assertSame([1, 'first-receipt'], [$order->status, $order->callback_no]);
        $this->assertNotNull($order->paid_at);
        $this->assertSame(0, DB::table('v2_user')->value('balance'));
        Queue::assertPushed(OrderHandleJob::class, 1);
    }

    public function test_negative_plan_price_cannot_become_a_free_order(): void
    {
        DB::table('v2_plan')->update(['month_price' => -1]);
        $this->postJson('/_test/save', $this->buyer + $this->purchase)->assertStatus(500);
        $this->assertSame(0, Order::count());
    }

    public static function discounts(): array
    {
        return [
            'percentage plus membership' => [1000, 2, 20, 10, 300],
            'full coupon plus membership' => [1000, 2, 100, 10, 1000],
            'fixed coupon plus membership' => [1000, 1, 950, 10, 1000],
            'round once to a minor unit' => [1005, 2, 20, 10, 302],
        ];
    }

    /** @dataProvider discounts */
    #[DataProvider('discounts')]
    public function test_combined_discount_is_capped_before_using_balance($price, $type, $value, $member, $discount): void
    {
        DB::table('v2_plan')->update(['month_price' => $price]);
        DB::table('v2_user')->update(['discount' => $member, 'balance' => 150]);
        DB::table('v2_coupon')->insert(['code' => 'OFFER', 'type' => $type, 'value' => $value,
            'show' => 1, 'started_at' => time() - 60, 'ended_at' => time() + 3600]);
        $order = $this->saveOrder($this->purchase + ['coupon_code' => 'OFFER']);
        $used = min(150, $price - $discount);
        $this->assertSame($discount, $order->discount_amount);
        $this->assertSame($price - $discount - $used, $order->total_amount);
        $this->assertSame($used, $order->balance_amount ?? 0);
        $this->assertSame(150 - $used, DB::table('v2_user')->value('balance'));
    }

    public function test_discounted_order_without_balance_and_hidden_renewal(): void
    {
        DB::table('v2_coupon')->insert(['code' => 'SAVE', 'type' => 2, 'value' => 20, 'show' => 1,
            'started_at' => time() - 60, 'ended_at' => time() + 3600]);
        $order = $this->saveOrder($this->purchase + ['coupon_code' => 'SAVE']);
        $this->assertSame([200, 800], [$order->discount_amount, $order->total_amount]);
        $this->postJson('/_test/cancel', $this->buyer + ['trade_no' => $order->trade_no])->assertOk();
        DB::table('v2_plan')->update(['show' => 0]);
        $this->postJson('/_test/save', $this->buyer + $this->purchase)->assertStatus(500);
        DB::table('v2_user')->update(['plan_id' => 1, 'transfer_enable' => 100, 'expired_at' => time() + 86400]);
        $renew = $this->saveOrder($this->purchase);
        $this->assertSame([2, 1000], [$renew->type, $renew->total_amount]);
        $this->assertSame(0, DB::table('v2_user')->value('balance'));
    }

    public function test_balance_covers_price_and_reset_is_a_separate_order(): void
    {
        DB::table('v2_user')->update(['balance' => 1250]);
        $order = $this->saveOrder($this->purchase);
        $this->assertSame([1000, 0], [$order->balance_amount, $order->total_amount]);
        $body = $this->buyer + ['trade_no' => $order->trade_no];
        $this->postJson('/_test/checkout', $body)->assertOk()->assertJson(['type' => -1, 'data' => true]);
        $this->postJson('/_test/checkout', $body)->assertStatus(500);
        Queue::assertPushed(OrderHandleJob::class, 1);
        (new OrderService($order->fresh()))->open();
        $this->assertSame(3, $order->fresh()->status);
        $this->assertSame(250, DB::table('v2_user')->value('balance'));
        $reset = $this->saveOrder(['period' => 'reset_price', 'plan_id' => 1]);
        $this->assertSame([4, 200, 0], [$reset->type, $reset->balance_amount, $reset->total_amount]);
        $this->assertSame(50, DB::table('v2_user')->value('balance'));
        $this->assertSame(2, Order::count());
    }

    public static function bonusTiers(): array
    {
        return [
            'exact decimal reward' => [['5:0.29'], 500, 29],
            'below threshold' => [['5.10:1'], 509, 0],
            'at threshold' => [['5.10:1'], 510, 100],
            'highest eligible, not cumulative' => [['5.1:0.29', '5:0.20', '6:1'], 511, 29],
            'empty legacy entries' => [[null, '', '5:1'], 500, 100],
        ];
    }

    /** @dataProvider bonusTiers */
    #[DataProvider('bonusTiers')]
    public function test_deposit_details_and_wallet_agree_on_exact_bonus($tiers, $amount, $bonus): void
    {
        config(['v2board.deposit_bounus' => $tiers]);
        $order = $this->saveOrder(['period' => 'deposit', 'plan_id' => 0, 'deposit_amount' => $amount]);
        $this->postJson('/_test/detail', $this->buyer + ['trade_no' => $order->trade_no])
            ->assertOk()->assertJsonPath('data.bounus', $bonus)->assertJsonPath('data.get_amount', $amount + $bonus);
        $this->assertTrue((new OrderService($order))->paid('simulated-receipt'));
        (new OrderService($order->fresh()))->open();
        $this->assertSame(3, $order->fresh()->status);
        $this->assertSame($amount + $bonus, DB::table('v2_user')->value('balance'));
    }

    public function test_deposit_receipt_credits_wallet_only_once(): void
    {
        $fields = ['period' => 'deposit', 'plan_id' => 0];
        $this->postJson('/_test/save', $this->buyer + $fields + ['deposit_amount' => 0])->assertStatus(500);
        $order = $this->saveOrder($fields + ['deposit_amount' => 525]);
        $this->assertSame([9, 0, 525], [$order->type, $order->plan_id, $order->total_amount]);
        $this->assertSame(0, DB::table('v2_user')->value('balance'));
        $this->assertTrue((new OrderService($order))->paid('simulated-receipt'));
        $pending = $order->fresh();
        (new OrderService($pending))->open();
        (new OrderService($pending))->open();
        $this->assertSame(3, $order->fresh()->status);
        $this->assertSame(525, DB::table('v2_user')->value('balance'));
        $this->assertSame(1, Order::count());
        Queue::assertPushed(OrderHandleJob::class, 1);
    }

    public function test_missing_wallet_rolls_back_the_deposit_claim(): void
    {
        $deposit = $this->saveOrder(['period' => 'deposit', 'plan_id' => 0, 'deposit_amount' => 500]);
        $this->assertTrue((new OrderService($deposit))->paid('simulated-receipt'));
        DB::table('v2_user')->where('id', 1)->delete();
        try {
            (new OrderService($deposit->fresh()))->open();
            $this->fail('A missing wallet cannot receive a deposit');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $e) {
            $this->assertSame(500, $e->getStatusCode());
        }
        $this->assertSame(1, $deposit->fresh()->status);
        $this->assertSame(0, DB::transactionLevel());
    }
}
