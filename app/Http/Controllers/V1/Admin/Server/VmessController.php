<?php

namespace App\Http\Controllers\V1\Admin\Server;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ServerVmessSave;
use App\Http\Requests\Admin\ServerVmessUpdate;
use App\Models\ServerVmess;
use Illuminate\Http\Request;

class VmessController extends Controller
{
    public function save(ServerVmessSave $request)
    {
        $params = $request->validated();

        if ($request->input('id')) {
            $server = ServerVmess::find($request->input('id'));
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

        if (!ServerVmess::create($params)) {
            throw new PanelError('admin_create_failed');
        }

        return response([
            'data' => true
        ]);
    }

    public function drop(Request $request)
    {
        if ($request->input('id')) {
            $server = ServerVmess::find($request->input('id'));
            if (!$server) {
                throw new PanelError('admin_node_id_missing');
            }
        }
        return response([
            'data' => $server->delete()
        ]);
    }

    public function update(ServerVmessUpdate $request)
    {
        $params = $request->only([
            'show',
        ]);

        $server = ServerVmess::find($request->input('id'));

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
        $server = ServerVmess::find($request->input('id'));
        $server->show = 0;
        if (!$server) {
            throw new PanelError('admin_server_missing');
        }
        if (!ServerVmess::create($server->toArray())) {
            throw new PanelError('admin_copy_failed');
        }

        return response([
            'data' => true
        ]);
    }
}
