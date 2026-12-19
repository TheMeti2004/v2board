<?php

namespace App\Http\Controllers\V1\Admin\Server;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ServerShadowsocksSave;
use App\Http\Requests\Admin\ServerShadowsocksUpdate;
use App\Models\ServerShadowsocks;
use Illuminate\Http\Request;

class ShadowsocksController extends Controller
{
    public function save(ServerShadowsocksSave $request)
    {
        $params = $request->validated();
        if ($request->input('id')) {
            $server = ServerShadowsocks::find($request->input('id'));
            if (!$server) {
                throw new PanelError('admin_server_missing');
            }
            try {
                $server->update($params);
            } catch (\Exception $e) {
                throw new PanelError('admin_save_failed');
            }
            return response([
                'data' => true
            ]);
        }

        if (!ServerShadowsocks::create($params)) {
            throw new PanelError('admin_create_failed');
        }

        return response([
            'data' => true
        ]);
    }

    public function drop(Request $request)
    {
        if ($request->input('id')) {
            $server = ServerShadowsocks::find($request->input('id'));
            if (!$server) {
                throw new PanelError('admin_node_id_missing');
            }
        }
        return response([
            'data' => $server->delete()
        ]);
    }

    public function update(ServerShadowsocksUpdate $request)
    {
        $params = $request->only([
            'show',
        ]);

        $server = ServerShadowsocks::find($request->input('id'));

        if (!$server) {
            throw new PanelError('admin_server_not_found');
        }
        try {
            $server->update($params);
        } catch (\Exception $e) {
            throw new PanelError('admin_save_failed');
        }

        return response([
            'data' => true
        ]);
    }

    public function copy(Request $request)
    {
        $server = ServerShadowsocks::find($request->input('id'));
        $server->show = 0;
        if (!$server) {
            throw new PanelError('admin_server_missing');
        }
        if (!ServerShadowsocks::create($server->toArray())) {
            throw new PanelError('admin_copy_failed');
        }

        return response([
            'data' => true
        ]);
    }
}
