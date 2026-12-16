<?php
namespace App\Logging;

use Illuminate\Support\Facades\Log;
use Monolog\Handler\AbstractProcessingHandler;
use Monolog\Logger;
use App\Models\Log as LogModel;

class MysqlLoggerHandler extends AbstractProcessingHandler
{
    public function __construct($level = Logger::DEBUG, bool $bubble = true)
    {
        parent::__construct($level, $bubble);
    }

    protected function write(array $record): void
    {
        // Keep only identifiers required for financial reconciliation. Request
        // bodies, query strings, stack traces and gateway payloads stay out of logs.
        $context = [];
        $exception = $record['context']['exception'] ?? null;
        if ($exception instanceof \Throwable) $context['exception'] = get_class($exception);
        if ($record['message'] === 'Payment received for cancelled order') {
            $context['trade_no'] = $record['context']['trade_no'];
            $context['receipt_hash'] = hash('sha256', (string) $record['context']['callback_no']);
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

            LogModel::insert(
                $log
            );
        } catch (\Exception $e) {
            Log::channel('daily')->error('Database log unavailable', $context);
        }
    }
}
