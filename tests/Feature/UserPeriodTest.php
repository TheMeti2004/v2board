<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\User\UserController;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class UserPeriodTest extends TestCase
{
    public function test_new_period_only_consumes_time_once_for_an_exhausted_subscription(): void
    {
        config([
            'database.default' => 'user_period',
            'database.connections.user_period' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => ''],
            'v2board.allow_new_period' => 1,
        ]);
        DB::statement('CREATE TABLE v2_plan (id INTEGER PRIMARY KEY, reset_traffic_method INTEGER)');
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, plan_id INTEGER, transfer_enable INTEGER,
            u INTEGER, d INTEGER, expired_at INTEGER, updated_at INTEGER)');
        DB::table('v2_plan')->insert(['id' => 1, 'reset_traffic_method' => 0]);
        $expiry = time() + 90 * 86400;
        DB::table('v2_user')->insert([
            'id' => 1, 'plan_id' => 1, 'transfer_enable' => 100, 'u' => 15, 'd' => 85, 'expired_at' => $expiry
        ]);
        $this->app['router']->post('/_test/new-period', [UserController::class, 'newPeriod']);
        $body = ['user' => ['id' => 1]];
        $this->postJson('/_test/new-period', $body)->assertOk()->assertJson(['data' => true]);
        $result = ['u' => 0, 'd' => 0, 'expired_at' => $expiry - 30 * 86400];
        $this->assertDatabaseHas('v2_user', $result);
        $this->postJson('/_test/new-period', $body)->assertStatus(500);
        $this->assertDatabaseHas('v2_user', $result);
    }
}
