<?php

namespace App\Http\Controllers\V1\Admin\Server;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Models\ServerRoute;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class RouteController extends Controller
{
    public function fetch(Request $request)
    {
        $routes = ServerRoute::get();
        foreach ($routes as $k => $route) {
            $array = json_decode($route->match, true);
            if (is_array($array)) $routes[$k]['match'] = $array;
        }
        return [
            'data' => $routes
        ];
    }

    public function save(Request $request)
    {
        $params = $request->validate([
            'remarks' => 'required',
            'match' => 'array|required_unless:action,default_out',
            'action' => 'required|in:block,block_ip,block_port,protocol,dns,route,route_ip,default_out',
            'action_value' => 'nullable'
        ], [
            'remarks.required' => __('备注不能为空'),
            'match.required_unless' => __('匹配值不能为空'),
            'action.required' => __('动作类型不能为空'),
            'action.in' => __('动作类型参数有误')
        ]);
        if (($params['action'] ?? '') === 'default_out') {
            $normalizedMatch = [];
        } else {
            $normalizedMatch = array_values(array_filter($params['match'], static function ($line) {
                return is_string($line) && trim($line) !== '';
            }));
            if (!$normalizedMatch) throw new PanelError('admin_match_required', 422);
        }
        $params['match'] = json_encode($normalizedMatch);
        if ($request->input('id')) {
            try {
                $route = ServerRoute::findOrFail($request->input('id'));
                $route->update($params);
                return [
                    'data' => true
                ];
            } catch (\Exception $e) {
                throw new PanelError('admin_save_failed');
            }
        }
        if (!ServerRoute::create($params)) throw new PanelError('admin_create_failed');
        return [
            'data' => true
        ];
    }

    public function drop(Request $request)
    {
        $route = ServerRoute::find($request->input('id'));
        if (!$route) throw new PanelError('admin_route_missing');
        if (!$route->delete()) throw new PanelError('admin_delete_failed');
        return [
            'data' => true
        ];
    }
}
