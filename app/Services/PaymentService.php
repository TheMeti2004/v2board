<?php

namespace App\Services;

use App\Exceptions\PanelError;
use App\Models\Payment;
use App\Support\FrontendPreview;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class PaymentService
{
    public $method;
    protected $class;
    protected $config;
    protected $payment;

    public function __construct($method, $id = NULL, $uuid = NULL)
    {
        $this->method = $method;
        $this->class = '\\App\\Payments\\' . $this->method;
        if (!class_exists($this->class)) throw new PanelError('gateway_unavailable');
        if ($id) $payment = Payment::find($id)->toArray();
        if ($uuid) $payment = Payment::where('uuid', $uuid)->where('payment', $method)->first()->toArray();
        $this->config = [];
        if (isset($payment)) {
            $this->config = $payment['config'];
            $this->config['enable'] = $payment['enable'];
            $this->config['id'] = $payment['id'];
            $this->config['uuid'] = $payment['uuid'];
            $this->config['notify_domain'] = $payment['notify_domain'];
        };
        $this->payment = new $this->class($this->config);
    }

    public function notify($params)
    {
        if (!$this->config['enable']) abort(500, 'gate is not enable');
        return $this->payment->notify($params);
    }

    public function pay($order)
    {
        // custom notify domain name
        $notifyUrl = url("/api/v1/guest/payment/notify/{$this->method}/{$this->config['uuid']}");
        if ($this->config['notify_domain']) {
            $parseUrl = parse_url($notifyUrl);
            $notifyUrl = $this->config['notify_domain'] . $parseUrl['path'];
        }
        // Keep the opt-in preview on a local gateway round trip. Never accept a client return URL.
        $returnBase = $this->currentBase() ?: rtrim(url('/'), '/');
        $query = FrontendPreview::requested('user') ? '?ui=preview' : '';
        $returnUrl = $returnBase . '/' . $query . '#/order/' . $order['trade_no'];
        try {
            return $this->payment->pay([
                'notify_url' => $notifyUrl,
                'return_url' => $returnUrl,
                'trade_no' => $order['trade_no'],
                'total_amount' => $order['total_amount'],
                'user_id' => $order['user_id'],
                'stripe_token' => $order['stripe_token']
            ]);
        } catch (PanelError $e) {
            throw $e;
        } catch (\Exception $e) {
            // A gateway may have received the charge even if its response was lost.
            logger()->warning('Payment result unavailable', ['exception' => get_class($e)]);
            throw new PanelError('payment_unknown', $e instanceof HttpExceptionInterface ? $e->getStatusCode() : 500);
        }
    }

    public function form()
    {
        $form = $this->payment->form();
        $keys = array_keys($form);
        foreach ($keys as $key) {
            if (isset($this->config[$key])) $form[$key]['value'] = $this->config[$key];
        }
        return $form;
    }

    private function currentBase()
    {
        $origin = request()->header('Origin');

        if ($origin && preg_match('#^https?://[A-Za-z0-9.\-:\[\]]+$#i', $origin)) {
            return rtrim($origin, '/');
        }

        $host = request()->header('X-Forwarded-Host')
            ?: request()->header('X-Original-Host')
            ?: request()->header('Host');

        if ($host) {
            $host = trim(explode(',', $host)[0]);

            if (preg_match('/^[A-Za-z0-9.\-:\[\]]+$/', $host)) {
                $scheme = request()->header('X-Forwarded-Proto')
                    ?: (request()->secure() ? 'https' : 'http');
                return $scheme . '://' . $host;
            }
        }

        return '';
    }
}
