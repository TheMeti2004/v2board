<?php

namespace App\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;
use Throwable;

class HealthController extends Controller
{
    public function show(): JsonResponse
    {
        $mysql = $this->mysqlReady();
        $redis = $this->redisReady();
        $ready = $mysql && $redis;

        return response()->json([
            'data' => [
                'status' => $ready ? 'ok' : 'unavailable',
                'checks' => [
                    'mysql' => $mysql,
                    'redis' => $redis,
                ],
            ],
        ], $ready ? 200 : 503, ['Cache-Control' => 'no-store']);
    }

    private function mysqlReady(): bool
    {
        try {
            return DB::selectOne('SELECT 1') !== null;
        } catch (Throwable $e) {
            return false;
        }
    }

    private function redisReady(): bool
    {
        try {
            // Different Redis clients return a boolean or a PONG response.
            $reply = Redis::ping();
            return $reply === true || in_array((string) $reply, ['PONG', '+PONG'], true);
        } catch (Throwable $e) {
            return false;
        }
    }
}
