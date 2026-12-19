<?php

namespace App\Exceptions;

use App\Http\Middleware\Language;
use Illuminate\Foundation\Exceptions\Handler as ExceptionHandler;
use Illuminate\Support\Arr;
use Illuminate\Validation\ValidationException;
use Illuminate\View\ViewException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class Handler extends ExceptionHandler
{
    /**
     * A list of the exception types that are not reported.
     *
     * @var array
     */
    protected $dontReport = [
        //
    ];

    /**
     * A list of the inputs that are never flashed for validation exceptions.
     *
     * @var array
     */
    protected $dontFlash = [
        'password',
        'password_confirmation',
    ];

    /**
     * Report or log an exception.
     *
     * @param  \Throwable  $exception
     * @return void
     *
     * @throws \Throwable
     */
    public function report(Throwable $exception)
    {
        parent::report($exception);
    }

    /**
     * Render an exception into an HTTP response.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  \Throwable  $exception
     * @return \Symfony\Component\HttpFoundation\Response
     *
     * @throws \Throwable
     */
    public function render($request, Throwable $exception)
    {
        // Maintenance errors can occur before the API middleware group runs.
        if ($request->is('api/*')) {
            $request->headers->set('Accept', 'application/json');
            if (!$request->attributes->get(Language::ACTIVE)) {
                return (new Language())->handle($request, fn ($request) => $this->renderLocalized($request, $exception));
            }
        }
        return $this->renderLocalized($request, $exception);
    }

    private function renderLocalized($request, Throwable $exception)
    {
        if ($exception instanceof ViewException) {
            $exception = new HttpException(500, __('The theme could not be displayed. Check its settings.'), $exception);
        }
        return parent::render($request, $exception);
    }

    protected function invalidJson($request, ValidationException $exception)
    {
        if (!$request->is('api/*')) return parent::invalidJson($request, $exception);

        $errors = $exception->errors();
        $field = array_key_first($errors);
        $message = $errors[$field][0] ?? __('Invalid parameter');
        $count = count(Arr::flatten($errors)) - 1;
        if ($count > 0) $message .= ' ' . __('Additional errors (:count)', ['count' => $count]);
        $response = response()->json(['message' => $message, 'errors' => $errors], $exception->status);
        $failed = $exception->validator->failed()[$field] ?? [];
        $code = match (true) {
            $field === 'email' && !isset($failed['Required']) => 'email_invalid',
            in_array($field, ['password', 'new_password'], true) && isset($failed['Min']) => 'password_short',
            $field === 'email_code' => 'verification_invalid',
            default => 'validation_failed',
        };
        $response->headers->set('X-V2Board-Error', $code);
        return $response;
    }

    private function publicMessage(Throwable $e): string
    {
        if ($e instanceof PanelError) return $e->getMessage();
        if ($this->isHttpException($e)) {
            $key = match ($e->getStatusCode()) {
                404 => 'Resource not found',
                405 => 'Method not allowed',
                413 => 'Request too large',
                429 => 'Too many requests, please try again later.',
                503 => 'Service temporarily unavailable',
                default => null,
            };
            if ($key !== null && ($e->getMessage() === '' || in_array($e->getStatusCode(), [404, 405, 413, 503], true))) {
                return __($key);
            }
            if ($e->getMessage() !== '') return $e->getMessage();
        }
        return __("Uh-oh, we've had some problems, we're working on it.");
    }

    protected function convertExceptionToArray(Throwable $e)
    {
        return config('app.debug') ? [
            'message' => $e->getMessage(),
            'exception' => get_class($e),
            'file' => $e->getFile(),
            'line' => $e->getLine(),
            'trace' => collect($e->getTrace())->map(function ($trace) {
                return Arr::except($trace, ['args']);
            })->all(),
        ] : [
            'message' => $this->publicMessage($e),
        ];
    }
}
