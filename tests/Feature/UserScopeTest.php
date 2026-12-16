<?php

namespace Tests\Feature;

use App\Http\Controllers\V1\Admin\UserController;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class UserScopeTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->app->detectEnvironment(function () { return 'testing'; });
        config([
            'frontend.admin' => 'preview',
            'cache.default' => 'array',
            'database.default' => 'bulk_test',
            'database.connections.bulk_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']
        ]);
        DB::statement('CREATE TABLE v2_user (id INTEGER PRIMARY KEY, email TEXT,
            banned INTEGER DEFAULT 0, updated_at INTEGER, invite_user_id INTEGER)');
        foreach (['v2_order', 'v2_invite_code', 'v2_ticket'] as $name) {
            DB::statement("CREATE TABLE {$name} (id INTEGER PRIMARY KEY, user_id INTEGER)");
        }
        DB::statement('CREATE TABLE v2_ticket_message (id INTEGER PRIMARY KEY, ticket_id INTEGER)');
        DB::table('v2_user')->insert([
            ['id' => 1, 'email' => 'outside@example.test'],
            ['id' => 2, 'email' => 'inside@scope.test'],
        ]);
        $this->app['router']->post('/_test/scope', [UserController::class, 'previewScope']);
        $this->app['router']->post('/_test/apply/{operation}', [UserController::class, 'applyScope']);
    }

    private function selection(): array
    {
        return [
            'user' => ['id' => 1],
            'filter' => [['key' => 'email', 'condition' => '模糊', 'value' => '@scope.test']],
        ];
    }

    private function confirm(string $action = 'ban'): array
    {
        $scope = $this->postJson('/_test/scope', $this->selection() + ['action' => $action])
            ->assertOk()->json('data');
        return $this->selection() + $scope;
    }

    /** @dataProvider newPanelEnvironments */
    #[DataProvider('newPanelEnvironments')]
    public function test_new_panel_can_confirm_once_and_only_act_on_the_filtered_selection(string $env): void
    {
        $this->app->instance('env', $env);
        config(['frontend.admin' => 'new']);
        $body = $this->confirm();
        $this->assertSame(1, $body['total']);
        $this->postJson('/_test/apply/ban', $body)->assertOk();
        $this->assertSame([2], DB::table('v2_user')->where('banned', 1)->pluck('id')->all());
        $this->postJson('/_test/apply/ban', $body)->assertStatus(409);
    }

    public static function newPanelEnvironments(): array
    {
        return [['testing'], ['production']];
    }

    public function test_preview_remains_disabled_in_production_and_new_panel_requires_admin_auth(): void
    {
        $this->app->instance('env', 'production');
        $request = $this->selection() + ['action' => 'ban'];
        $this->postJson('/_test/scope', $request)->assertForbidden();
        config(['frontend.admin' => 'new']);
        $path = config('v2board.secure_path', config('v2board.frontend_admin_path', hash('crc32b', config('app.key'))));
        $this->postJson("/api/v1/$path/user/previewScope", $request)->assertForbidden();
    }

    public function test_same_size_but_changed_targets_and_another_actor_cannot_use_confirmation(): void
    {
        $body = $this->confirm();
        $this->postJson('/_test/apply/ban', ['user' => ['id' => 3]] + $body)->assertStatus(409);
        DB::table('v2_user')->where('id', 2)->update(['email' => 'other@example.test']);
        DB::table('v2_user')->insert(['id' => 3, 'email' => 'replacement@scope.test']);
        $this->postJson('/_test/apply/ban', $body)->assertStatus(409);
        $this->assertSame(0, DB::table('v2_user')->where('banned', 1)->count());
    }

    public function test_paging_does_not_limit_the_final_write_or_allow_replay(): void
    {
        foreach (array_chunk(range(3, 1002), 100) as $chunk) {
            DB::table('v2_user')->insert(array_map(function ($id) {
                return ['id' => $id, 'email' => "test{$id}@scope.test"];
            }, $chunk));
        }
        $body = $this->confirm();
        $this->assertSame(1001, $body['total']);
        $this->postJson('/_test/apply/ban', $body)->assertOk();
        $this->assertSame(1001, DB::table('v2_user')->where('banned', 1)->count());
        $this->assertEquals(0, DB::table('v2_user')->where('id', 1)->value('banned'));
        $this->postJson('/_test/apply/ban', $body)->assertStatus(409);
    }

    public function test_delete_only_removes_matching_relations(): void
    {
        foreach ([1, 2] as $id) {
            foreach (['v2_order', 'v2_invite_code', 'v2_ticket'] as $table) {
                DB::table($table)->insert(['id' => $id, 'user_id' => $id]);
            }
            DB::table('v2_ticket_message')->insert(['id' => $id, 'ticket_id' => $id]);
        }
        DB::table('v2_user')->where('id', 1)->update(['invite_user_id' => 2]);
        $this->postJson('/_test/apply/allDel', $this->confirm('allDel'))->assertOk();
        foreach (['v2_user', 'v2_order', 'v2_invite_code', 'v2_ticket', 'v2_ticket_message'] as $table) {
            $this->assertEquals([1], DB::table($table)->pluck('id')->all());
        }
        $this->assertNull(DB::table('v2_user')->where('id', 1)->value('invite_user_id'));
    }

    public function test_empty_or_invalid_filter_and_disabled_preview_are_rejected(): void
    {
        foreach (['', '%', '   ', null, []] as $value) {
            $body = $this->selection();
            $body['filter'][0]['value'] = $value;
            $this->postJson('/_test/scope', $body + ['action' => 'ban'])->assertStatus(422);
        }
        config(['frontend.admin' => 'legacy']);
        $this->postJson('/_test/scope', $this->selection() + ['action' => 'ban'])->assertForbidden();
    }
}
