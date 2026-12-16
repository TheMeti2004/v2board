<?php
namespace App\Logging;

use Illuminate\Support\Facades\Log;
use Monolog\Handler\AbstractProcessingHandler;
use Monolog\LogRecord;
use App\Models\Log as LogModel;

class MysqlLoggerHandler extends AbstractProcessingHandler
{
    /** @param array|LogRecord $record Monolog 2 arrays or Monolog 3 records. */
    protected function write($record): void
    {
        if ($record instanceof LogRecord) {
            $record = $record->toArray();
        }

        // Keep only identifiers required for financial reconciliation. Request
        // bodies, query strings, stack traces and gateway payloads stay out of logs.
        $context = [];
        $exception = $record['context']['exception'] ?? null;
        if ($exception instanceof \Throwable) $context['exception'] = get_class($exception);
        if ($record['message'] === 'Payment received for cancelled order') {
            $trade = $record['context']['trade_no'] ?? null;
            $receipt = $record['context']['callback_no'] ?? null;
            if (is_string($trade) || is_int($trade)) $context['trade_no'] = $trade;
            if (is_string($receipt) || is_int($receipt)) $context['receipt_hash'] = hash('sha256', (string) $receipt);
        }
        try {
            $route = request()->route();
            $log = [
                'title' => $exception ? 'Application exception' : $record['message'],
                'level' => $record['level_name'],
                'host' => $record['request_host'] ?? request()->getSchemeAndHttpHost(),
                'uri' => $route ? $route->uri() : '/',
                'method' => $record['request_method'] ?? request()->getMethod(),
                'ip' => request()->getClientIp(),
                'data' => '{}',
                'context' => json_encode($context),
                'created_at' => $record['datetime']->getTimestamp(),
                'updated_at' => $record['datetime']->getTimestamp(),
            ];

            LogModel::insert($log);
        } catch (\Exception $e) {
            Log::channel('daily')->error('Database log unavailable', $context);
        }
    }
}
