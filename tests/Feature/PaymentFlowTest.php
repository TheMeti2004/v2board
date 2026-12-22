<?php

namespace Tests\Feature;

use App\Exceptions\PanelError;
use App\Http\Controllers\V1\Admin\PaymentController as AdminPaymentController;
use App\Http\Controllers\V1\Guest\PaymentController;
use App\Http\Controllers\V1\User\OrderController;
use App\Jobs\OrderHandleJob;
use App\Support\CodeExport;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

// Loaded only by PHPUnit. This driver is never installed or listed as a real gateway.
class CheckoutStub
{
    private $config;

    public function __construct($config)
    {
        $this->config = $config;
    }

    public function pay($order)
    {
        if ((float) $order['total_amount'] !== 1075.0 ||
            parse_url($order['return_url'], PHP_URL_PATH) !== '/' ||
            parse_url($order['return_url'], PHP_URL_FRAGMENT) !== '/order/example-1' ||
            parse_url($order['notify_url'], PHP_URL_PATH) !== '/api/v1/guest/payment/notify/CheckoutStub/test-id') {
            throw new \LogicException('Unexpected checkout payload');
        }
        if (isset($this->config['declined'])) {
            if ($this->config['declined']) throw new PanelError('card_declined');
            throw new \RuntimeException('private-gateway-detail');
        }
        return $this->config['result'];
    }

    public function notify($params)
    {
        return ['trade_no' => 'example-1', 'callback_no' => 'test-receipt'];
    }
}

class PaymentFlowTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        if (!class_exists('App\Payments\CheckoutStub', false)) {
            class_alias(CheckoutStub::class, 'App\Payments\CheckoutStub');
        }
        config([
            'database.default' => 'checkout_test',
            'database.connections.checkout_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']
        ]);
        DB::statement('CREATE TABLE v2_payment (id INTEGER PRIMARY KEY, enable INTEGER, payment TEXT,
            uuid TEXT, config TEXT, handling_fee_percent REAL, handling_fee_fixed INTEGER, notify_domain TEXT)');
        DB::statement('CREATE TABLE v2_order (id INTEGER PRIMARY KEY, trade_no TEXT, status INTEGER, user_id INTEGER,
            total_amount INTEGER, payment_id INTEGER, handling_amount INTEGER, callback_no TEXT, paid_at INTEGER, updated_at INTEGER)');
        DB::table('v2_order')->insert([
            'trade_no' => 'example-1', 'user_id' => 1, 'status' => 0, 'total_amount' => 1000
        ]);
        $this->app['router']->post('/_test/checkout', [OrderController::class, 'checkout']);
        $this->app['router']->get('/_test/check', [OrderController::class, 'check']);
        $this->app['router']->post('/_test/notify/{method}/{uuid}', [PaymentController::class, 'notify']);
    }

    public function test_offline_gateway_inventory_and_configuration_round_trip(): void
    {
        $drivers = [
            'AlipayF2F', 'BEasyPaymentUSDT', 'BTCPay', 'CoinPayments', 'Coinbase', 'EPay', 'EPayQrcode', 'Epusdt',
            'Paytaro', 'PaytaroQR', 'StripeALL', 'StripeAlipay', 'StripeCheckout', 'StripeCredit', 'StripeWepay', 'WechatPayNative',
        ];
        $this->app['router']->get('/_test/methods', [AdminPaymentController::class, 'getPaymentMethods']);
        $this->app['router']->get('/_test/form', [AdminPaymentController::class, 'getPaymentForm']);
        $listed = $this->getJson('/_test/methods')->assertOk()->json('data');
        sort($listed, SORT_STRING);
        $this->assertSame($drivers, $listed);
        $defaults = [];
        foreach ($drivers as $index => $driver) {
            $url = '/_test/form?payment=' . $driver;
            $form = $this->getJson($url)->assertOk()->json('data');
            $defaults[$driver] = $form;
            $values = [];
            foreach ($form as $key => $field) {
                if ($field['type'] === 'alert') {
                    $this->assertNotEmpty($field['content'], $driver);
                    continue;
                }
                $this->assertNotEmpty($field['label'], $driver);
                $this->assertSame('input', $field['type'], $driver . '/' . $key);
                $values[$key] = 'fixture-' . $driver . '-' . $key;
            }
            $this->assertNotEmpty($values, $driver);
            $id = $index + 1;
            DB::table('v2_payment')->insert(['id' => $id, 'payment' => $driver, 'enable' => 0,
                'uuid' => 'offline-' . $id, 'config' => json_encode($values, JSON_THROW_ON_ERROR)]);
            $saved = $this->getJson($url . '&id=' . $id)->assertOk()->json('data');
            foreach ($values as $key => $value) {
                $this->assertSame($value, $saved[$key]['value'], $driver . '/' . $key);
            }
        }
        // Every ID below exists, but belongs to the next driver in the register.
        foreach ($drivers as $index => $driver) {
            $otherId = ($index + 1) % count($drivers) + 1;
            $form = $this->getJson('/_test/form?payment=' . $driver . '&id=' . $otherId)->assertOk()->json('data');
            $this->assertSame($defaults[$driver], $form, $driver);
        }
    }

    public function test_verified_receipt_for_cancelled_order_is_flagged_for_reconciliation(): void
    {
        DB::table('v2_payment')->insert(['id' => 1, 'payment' => 'CheckoutStub', 'enable' => 1,
            'uuid' => 'test-id', 'config' => '{}']);
        DB::table('v2_order')->update(['status' => 2]);
        Log::shouldReceive('warning')->once()->with('Payment received for cancelled order', [
            'trade_no' => 'example-1', 'callback_no' => 'test-receipt',
        ]);
        $this->assertSame('success', $this->postJson('/_test/notify/CheckoutStub/test-id')->assertOk()->getContent());
        $this->assertSame(2, DB::table('v2_order')->value('status'));
        Queue::assertNothingPushed();
    }

    public function test_retried_gateway_notification_is_acknowledged_without_repeating_fulfilment(): void
    {
        config(['v2board.telegram_bot_enable' => 0]);
        DB::table('v2_payment')->insert(['id' => 1, 'payment' => 'CheckoutStub', 'enable' => 1,
            'uuid' => 'test-id', 'config' => '{}']);
        for ($i = 0; $i < 2; $i++) {
            $this->assertSame('success', $this->postJson('/_test/notify/CheckoutStub/test-id')->assertOk()->getContent());
        }
        $this->assertSame(1, DB::table('v2_order')->value('status'));
        Queue::assertPushed(OrderHandleJob::class, 1);
    }

    public static function results(): array
    {
        return [
            'QR' => [0, 'test-payment-code'],
            'redirect' => [1, 'https://gateway.invalid/example'],
            'PaytaroQR standalone return' => [1, 'https://shop.invalid/paytaro-qr/pay.php?uuid=example'],
            'StripeCredit success' => [2, true],
            'StripeCredit failure' => [2, false]
        ];
    }

    /** @dataProvider results */
    #[DataProvider('results')]
    public function test_gateway_responses_leave_order_pending_until_confirmed($type, $data): void
    {
        $result = compact('type', 'data');
        DB::table('v2_payment')->insert([
            'id' => 1, 'payment' => 'CheckoutStub', 'enable' => 1, 'uuid' => 'test-id',
            'handling_fee_percent' => 2.5, 'handling_fee_fixed' => 50,
            'config' => json_encode(['result' => $result])
        ]);
        $this->postJson('/_test/checkout', [
            'trade_no' => 'example-1', 'user' => ['id' => 1], 'method' => 1
        ])->assertOk()->assertJson($result);
        $this->getJson('/_test/check?trade_no=example-1&user[id]=1')->assertOk()->assertJson(['data' => 0]);
        $this->assertEquals(75, DB::table('v2_order')->value('handling_amount'));
        Queue::assertNothingPushed();
    }

    public function test_translated_charge_refusal_and_lost_response_are_distinct_and_keep_order_pending(): void
    {
        $this->app['router']->post('/api/v1/_test/checkout', [OrderController::class, 'checkout'])->middleware('api');
        DB::table('v2_payment')->insert([
            'id' => 1, 'payment' => 'CheckoutStub', 'enable' => 1, 'uuid' => 'test-id',
            'handling_fee_percent' => 2.5, 'handling_fee_fixed' => 50, 'config' => '{}',
        ]);
        foreach (['en-US', 'fa-IR', 'zh-CN', 'ru-RU'] as $locale) {
            foreach (['payment_unknown', 'card_declined'] as $code) {
                DB::table('v2_payment')->update(['config' => json_encode(['declined' => $code === 'card_declined'])]);
                $this->postJson('/api/v1/_test/checkout', [
                    'trade_no' => 'example-1', 'user' => ['id' => 1], 'method' => 1,
                ], ['Content-Language' => $locale])->assertStatus(500)
                    ->assertHeader('X-V2Board-Error', $code)->assertHeader('Content-Language', $locale)
                    ->assertExactJson(['message' => __($code === 'card_declined'
                        ? 'Payment failed. Please check your credit card information'
                        : 'Payment status unknown. Check the order before paying again.', [], $locale)]);
                $this->assertDatabaseHas('v2_order', [
                    'trade_no' => 'example-1', 'status' => 0, 'total_amount' => 1000, 'handling_amount' => 75,
                ]);
            }
        }
        Queue::assertNothingPushed();
    }

    public function test_free_order_does_not_contact_gateway_or_dispatch_twice(): void
    {
        DB::table('v2_order')->update(['total_amount' => 0]);
        $data = ['trade_no' => 'example-1', 'user' => ['id' => 1]];
        $this->postJson('/_test/checkout', $data)->assertOk()->assertJson(['type' => -1, 'data' => true]);
        $this->getJson('/_test/check?trade_no=example-1&user[id]=1')->assertOk()->assertJson(['data' => 1]);
        $this->postJson('/_test/checkout', $data)->assertStatus(500);
        Queue::assertPushed(OrderHandleJob::class, 1);
    }

    public function test_export_quotes_bilingual_names_and_does_not_evaluate_formulas(): void
    {
        $row = CodeExport::row(['تست, "P4"', '=1+1', '500']);
        $this->assertSame(['تست, "P4"', "'=1+1", '500'], str_getcsv(trim($row), ',', '"', ''));
    }
}
