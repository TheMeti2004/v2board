<?php

namespace App\Services;

use App\Jobs\StatServerJob;
use App\Jobs\StatUserJob;
use App\Jobs\TrafficFetchJob;
use App\Models\Order;
use App\Models\Plan;
use App\Models\User;
use App\Support\TrafficReset;

class UserService
{
    public function getResetDay(User $user)
    {
        $plan = $user->plan ?? ($user->plan_id === null ? null : Plan::find($user->plan_id));
        if (!$plan) return null;
        return TrafficReset::daysUntil(
            TrafficReset::method($plan->reset_traffic_method), $user->expired_at, now()->getTimestamp()
        );
    }

    public function getResetPeriod(User $user)
    {
        if ($user->plan_id === null || $user->expired_at <= now()->getTimestamp()) return null;
        $plan = $user->plan ?? Plan::find($user->plan_id);
        if (!$plan) return null;
        $periods = [
            TrafficReset::MONTH_START => 1,
            TrafficReset::MONTH_ANNIVERSARY => 30,
            TrafficReset::YEAR_START => 12,
            TrafficReset::YEAR_ANNIVERSARY => 365,
        ];
        return $periods[TrafficReset::method($plan->reset_traffic_method)] ?? null;
    }

    public function isAvailable(User $user)
    {
        if (!$user->banned && $user->transfer_enable && ($user->expired_at > now()->getTimestamp() || $user->expired_at === NULL)) {
            return true;
        }
        return false;
    }

    public function getAvailableUsers()
    {
        return User::whereRaw('u + d < transfer_enable')
            ->where(function ($query) {
                $query->where('expired_at', '>', now()->getTimestamp())
                ->orWhereNull('expired_at');
            })
            ->where('banned', 0)
            ->get();
    }

    public function getDeviceLimitedUsers()
    {
        return User::whereRaw('u + d < transfer_enable')
            ->where(function ($query) {
                $query->where('expired_at', '>', now()->getTimestamp())
                ->orWhereNull('expired_at');
            })
            ->where('banned', 0)
            ->where('device_limit','>', 0)
            ->select('id')
            ->get();
    }

    public function getUnAvailbaleUsers()
    {
        return User::where(function ($query) {
            $query->where('expired_at', '<=', now()->getTimestamp())
                ->orWhere('expired_at', 0);
        })
            ->where(function ($query) {
            $query->where('plan_id', NULL)
                ->orWhere('transfer_enable', 0);
        })
            ->get();
    }

    public function getUsersByIds($ids)
    {
        return User::whereIn('id', $ids)->get();
    }

    public function getAllUsers()
    {
        return User::all();
    }

    public function addBalance(int $userId, int $balance):bool
    {
        $user = User::lockForUpdate()->find($userId);
        if (!$user) {
            return false;
        }
        $user->balance = $user->balance + $balance;
        if ($user->balance < 0) {
            return false;
        }
        if (!$user->save()) {
            return false;
        }
        return true;
    }

    public function isNotCompleteOrderByUserId(int $userId): bool
    {
        return Order::where('user_id', $userId)
            ->whereIn('status', [0, 1])
            ->exists();
    }

    public function trafficFetch(array $server, string $protocol, array $data)
    {
        TrafficFetchJob::dispatch($data, $server, $protocol);
        StatUserJob::dispatch($data, $server, $protocol, 'd');
        StatServerJob::dispatch($data, $server, $protocol, 'd');
    }

    public static function getMaxId()
    {
        return User::max('id');
    }
}
