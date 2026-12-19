<?php

namespace App\Exceptions;

use Symfony\Component\HttpKernel\Exception\HttpException;

/** Keep the legacy JSON body while exposing a language-independent error code. */
final class PanelError extends HttpException
{
    public function __construct(string $code, int $status = 500, array $parameters = [])
    {
        $keys = json_decode(file_get_contents(resource_path('panel-errors.json')), true, 512, JSON_THROW_ON_ERROR);
        $headers = ['X-V2Board-Error' => $code];
        if ($code === 'withdraw_minimum' && is_numeric($parameters['limit'] ?? null)) {
            $headers['X-V2Board-Limit'] = (string) $parameters['limit'];
        }
        parent::__construct($status, __($keys[$code], $parameters), null, $headers);
    }
}
