<?php

namespace Tests\Integration;

// The isolated integration test registers this driver in memory only.
final class SyntheticReceipt
{
    public static $trade;

    public function notify($payload)
    {
        return ['trade_no' => self::$trade, 'callback_no' => 'fixture-receipt'];
    }
}
