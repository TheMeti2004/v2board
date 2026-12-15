<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\Admin\PlanController;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PlanSaveTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // Always use a new, in-memory connection, even if the host has a cached config.
        config(['database.default' => 'plan_test', 'database.connections.plan_test' => [
            'driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '',
        ]]);
        DB::statement('CREATE TABLE v2_plan (id INTEGER PRIMARY KEY, name TEXT, group_id INTEGER,
            transfer_enable INTEGER, device_limit INTEGER, speed_limit INTEGER, created_at INTEGER, updated_at INTEGER)');
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, plan_id INTEGER, group_id INTEGER,
            transfer_enable INTEGER, device_limit INTEGER, speed_limit INTEGER, updated_at INTEGER)');
        DB::table('v2_plan')->insert(['id' => 1, 'name' => 'Original']);
        DB::table('v2_user')->insert(['id' => 1, 'plan_id' => 1, 'group_id' => 1,
            'transfer_enable' => 123, 'device_limit' => 5, 'speed_limit' => 20]);
        $this->app['router']->post('/_test/plans', [PlanController::class, 'save']);
    }

    private function savePlan(array $fields)
    {
        return $this->post('/_test/plans', $fields + [
            'name' => 'Updated', 'id' => 1, 'group_id' => 2, 'transfer_enable' => 10,
        ], ['Accept' => 'application/json']);
    }

    public function testDisabledFlagNeverUpdatesSubscribers()
    {
        $before = DB::table('v2_user')->first();
        foreach ([[], ['force_update' => 'false'], ['force_update' => '0'],
                  ['force_update' => false], ['force_update' => 0]] as $fields) {
            $this->savePlan($fields)->assertOk()->assertJson(['data' => true]);
            $this->assertEquals($before, DB::table('v2_user')->first());
        }
        $this->assertSame('Updated', DB::table('v2_plan')->value('name'));
    }

    public function testExplicitOptInAndExplicitNullLimits()
    {
        foreach (['true', '1', 1, true] as $i => $value) {
            $this->savePlan(['force_update' => $value, 'device_limit' => null, 'speed_limit' => 40 + $i])
                ->assertOk();
            $user = DB::table('v2_user')->first();
            $this->assertSame([2, 10737418240, null, 40 + $i],
                [$user->group_id, $user->transfer_enable, $user->device_limit, $user->speed_limit]);
        }
    }

    public function testInvalidFlagAndMissingLimitsCannotUpdateAnything()
    {
        $before = DB::table('v2_user')->first();
        foreach (['yes', 2, 'garbage', null, ['true']] as $value) {
            $this->savePlan(['force_update' => $value])->assertStatus(422)->assertJsonValidationErrors('force_update');
        }
        $this->savePlan(['force_update' => 'true'])->assertStatus(422)
            ->assertJsonValidationErrors(['device_limit', 'speed_limit']);
        $this->assertSame('Original', DB::table('v2_plan')->value('name'));
        $this->assertEquals($before, DB::table('v2_user')->first());
    }
}
