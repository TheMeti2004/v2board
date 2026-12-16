<?php

namespace App\Support;

use Carbon\CarbonImmutable;

final class TrafficReset
{
    public const MONTH_START = 0;
    public const MONTH_ANNIVERSARY = 1;
    public const NEVER = 2;
    public const YEAR_START = 3;
    public const YEAR_ANNIVERSARY = 4;

    public static function method($planMethod): int
    {
        return (int) ($planMethod ?? config('v2board.reset_traffic_method', self::MONTH_START));
    }

    public static function daysUntil(int $method, ?int $expiry, int $now): ?int
    {
        if ($expiry === null || $expiry <= $now || $method === self::NEVER) return null;
        $zone = config('app.timezone');
        $today = CarbonImmutable::createFromTimestamp($now, $zone)->startOfDay();
        $end = CarbonImmutable::createFromTimestamp($expiry, $zone);
        switch ($method) {
            case self::MONTH_START:
                $next = $today->day === 1 ? $today : $today->startOfMonth()->addMonth();
                break;
            case self::MONTH_ANNIVERSARY:
                $month = $today->startOfMonth();
                if ($end->day < $today->day) $month = $month->addMonth();
                $next = $month->day(min($end->day, $month->daysInMonth));
                // The existing command skips the final 25 days before expiry.
                if ($expiry - max($now, $next->getTimestamp()) <= 25 * 86400) return null;
                break;
            case self::YEAR_START:
                $next = $today->startOfYear();
                if ($next < $today) $next = $next->addYear();
                break;
            case self::YEAR_ANNIVERSARY:
                // An annual February 29 reset only runs in a leap year.
                $year = $today->year + (int) ($today->format('m-d') > $end->format('m-d'));
                while (!checkdate($end->month, $end->day, $year)) $year++;
                $next = $today->setDate($year, $end->month, $end->day);
                break;
            default:
                return null;
        }
        if ($next >= $end) return null;
        // Count local calendar dates, independently of Carbon's diffIn* defaults.
        return $today->diff($next)->days;
    }
}
