<?php

namespace Tests\Feature;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class SafeLogTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'log_test',
            'database.connections.log_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'logging.channels.daily.path' => storage_path('logs/fixture-' . bin2hex(random_bytes(6)) . '.log'),
        ]);
        $request = Request::create('/fixture?auth_data=private-marker', 'POST', [
            'password' => 'private-marker', 'payment' => ['secret' => 'private-marker'],
        ]);
        $this->app->instance('request', $request);
    }

    private function createLogTable(): void
    {
        DB::statement('CREATE TABLE v2_log (title TEXT, level TEXT, host TEXT, uri TEXT, method TEXT,
            ip TEXT, data TEXT, context TEXT, created_at INTEGER, updated_at INTEGER)');
    }

    public function test_request_fields_and_exception_details_are_not_stored(): void
    {
        $this->createLogTable();
        Log::channel('mysql')->error('private-marker', [
            'exception' => new \RuntimeException('private-marker'), 'token' => 'private-marker',
        ]);
        $entry = DB::table('v2_log')->first();
        $this->assertSame('Application exception', $entry->title);
        $this->assertSame('ERROR', $entry->level);
        $this->assertSame('POST', $entry->method);
        $this->assertSame(['exception' => \RuntimeException::class], json_decode($entry->context, true));
        $this->assertGreaterThan(0, $entry->created_at);
        $this->assertSame($entry->created_at, $entry->updated_at);
        $this->assertStringNotContainsString('private-marker', json_encode($entry));
    }

    public function test_cancelled_order_log_keeps_only_the_trade_number_and_receipt_hash(): void
    {
        $this->createLogTable();
        $message = 'Payment received for cancelled order';
        Log::channel('mysql')->warning($message, [
            'trade_no' => 'order-1', 'callback_no' => 'private-marker', 'token' => 'private-marker',
        ]);
        $entry = DB::table('v2_log')->first();
        $this->assertSame($message, $entry->title);
        $this->assertSame('WARNING', $entry->level);
        $this->assertSame([
            'trade_no' => 'order-1', 'receipt_hash' => hash('sha256', 'private-marker'),
        ], json_decode($entry->context, true));
        $this->assertStringNotContainsString('private-marker', json_encode($entry));

        Log::channel('mysql')->warning($message, ['callback_no' => ['private-marker']]);
        $this->assertSame(1, DB::table('v2_log')->where('context', '[]')->count());
    }

    public function test_failed_database_log_uses_a_sanitized_fallback(): void
    {
        // No log table in this SQLite connection.
        Log::channel('mysql')->warning('private-marker', ['token' => 'private-marker']);
        $paths = glob(substr(config('logging.channels.daily.path'), 0, -4) . '-*.log');
        $this->assertCount(1, $paths);
        try {
            $entry = file_get_contents($paths[0]);
            $this->assertStringContainsString('Database log unavailable', $entry);
            $this->assertStringNotContainsString('private-marker', $entry);
        } finally {
            unlink($paths[0]);
        }
    }
}
