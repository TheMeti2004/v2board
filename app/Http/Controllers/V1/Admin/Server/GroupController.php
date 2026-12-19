<?php

namespace App\Http\Controllers\V1\Admin\Server;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Models\Plan;
use App\Models\ServerGroup;
use App\Models\User;
use App\Services\ServerService;
use Illuminate\Http\Request;

class GroupController extends Controller
{
    public function fetch(Request $request)
    {
        if ($request->input('group_id')) {
            return response([
                'data' => [ServerGroup::find($request->input('group_id'))]
            ]);
        }
        $serverGroups = ServerGroup::get();
        $serverService = new ServerService();
        $servers = $serverService->getAllServers();
        foreach ($serverGroups as $k => $v) {
            $serverGroups[$k]['user_count'] = User::where('group_id', $v['id'])->count();
            $serverGroups[$k]['server_count'] = 0;
            foreach ($servers as $server) {
                if (in_array($v['id'], $server['group_id'])) {
                    $serverGroups[$k]['server_count'] = $serverGroups[$k]['server_count']+1;
                }
            }
        }
        return response([
            'data' => $serverGroups
        ]);
    }

    public function save(Request $request)
    {
        if (empty($request->input('name'))) {
            throw new PanelError('admin_group_name');
        }

        if ($request->has('id')) {
            $request->validate(['id' => 'required|integer|min:1']);
            $serverGroup = ServerGroup::find($request->input('id'));
            if (!$serverGroup) throw new PanelError('admin_group_missing', 404);
        } else {
            $serverGroup = new ServerGroup();
        }

        $serverGroup->name = $request->input('name');
        return response([
            'data' => $serverGroup->save()
        ]);
    }

    public function drop(Request $request)
    {
        $request->validate(['id' => 'required|integer|min:1']);
        $serverGroup = ServerGroup::find($request->input('id'));
        if (!$serverGroup) throw new PanelError('admin_group_missing', 404);

        // Match every server type counted by fetch().
        foreach ((new ServerService())->getAllServers() as $server) {
            if (in_array($serverGroup->id, $server['group_id'])) {
                throw new PanelError('admin_group_nodes');
            }
        }

        if (Plan::where('group_id', $request->input('id'))->first()) {
            throw new PanelError('admin_group_plans');
        }
        if (User::where('group_id', $request->input('id'))->first()) {
            throw new PanelError('admin_group_users');
        }
        return response([
            'data' => $serverGroup->delete()
        ]);
    }
}
