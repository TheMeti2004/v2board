<?php

// Run in a separate CLI process so the HTTP stream fallback is actually used.
if (PHP_SAPI !== 'cli' || getenv('APP_ENV') !== 'testing' || getenv('P12_USER') !== '1' ||
    !getenv('E2E_RUN') || getenv('DB_HOST') !== 'test-mysql' || function_exists('curl_init')) {
    throw new RuntimeException('Expected an isolated customer run with cURL disabled');
}

require 'vendor/autoload.php';
set_error_handler(static function ($severity, $message) {
    throw new ErrorException($message, 0, $severity);
}, E_DEPRECATED | E_WARNING);

// Check constructors outside Laravel's deprecation logger. Do not call pay or notify.
foreach (glob('app/Payments/*.php') as $file) {
    $service = new App\Services\PaymentService(basename($file, '.php'));
    if (!$service->form()) throw new RuntimeException('Expected a payment form');
}

define('PAYTARO_QR_API', 'http://test-gateway/__e2e/paytaro');
define('PAYTARO_QR_EMBED', true);
require 'public/paytaro-qr/pay.php';
$id = '00000000-0000-4000-8000-000000000125';
[$status, $body] = paytaro_qr_status_response($id);
if ($status !== 200 || json_decode($body, true, 512, JSON_THROW_ON_ERROR)['status'] !== 'PAID'
    || paytaro_qr_page_response('invalid', '')[0] !== 400
    || paytaro_qr_page_response(substr($id, 0, -1) . '6', '')[0] !== 404) {
    throw new RuntimeException('Unexpected QR status or page response');
}
echo "Offline payment forms and QR stream transport passed.\n";
