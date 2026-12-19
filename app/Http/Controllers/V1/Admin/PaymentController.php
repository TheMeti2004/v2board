<?php

namespace App\Http\Controllers\V1\Admin;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\PaymentSave;
use App\Models\Payment;
use App\Services\PaymentService;
use App\Utils\Helper;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

use function PHPUnit\Framework\stringContains;

class PaymentController extends Controller
{
    public function getPaymentMethods()
    {
        $methods = [];
        foreach (glob(base_path('app//Payments') . '/*.php') as $file) {
            $className = pathinfo($file, PATHINFO_FILENAME);
            if (strpos($className, 'Paytaro') !== false) {
                array_unshift($methods, pathinfo($file)['filename']);
            } else {
                array_push($methods, pathinfo($file)['filename']);
            }
        }
        return response([
            'data' => $methods
        ]);
    }

    public function fetch()
    {
        $payments = Payment::orderBy('sort', 'ASC')->get();
        foreach ($payments as $k => $v) {
            $notifyUrl = url("/api/v1/guest/payment/notify/{$v->payment}/{$v->uuid}");
            if ($v->notify_domain) {
                $parseUrl = parse_url($notifyUrl);
                $notifyUrl = $v->notify_domain . $parseUrl['path'];
            }
            $payments[$k]['notify_url'] = $notifyUrl;
        }
        return response([
            'data' => $payments
        ]);
    }

    public function getPaymentForm(Request $request)
    {
        $method = $request->input('payment');
        $id = $request->input('id');
        // Editing another method must start with its own defaults.
        if ($id && !Payment::where('id', $id)->where('payment', $method)->exists()) {
            $id = null;
        }
        $paymentService = new PaymentService($method, $id);
        return response([
            'data' => $paymentService->form()
        ]);
    }

    public function show(Request $request)
    {
        $payment = Payment::find($request->input('id'));
        if (!$payment) throw new PanelError('admin_payment_missing');
        $payment->enable = !$payment->enable;
        if (!$payment->save()) throw new PanelError('admin_save_failed');
        return response([
            'data' => true
        ]);
    }

    public function save(Request $request)
    {
        if (!config('v2board.app_url')) {
            throw new PanelError('admin_site_url_required');
        }
        $params = $request->validate([
            'name' => 'required',
            'icon' => 'nullable',
            'payment' => 'required',
            'config' => 'required',
            'notify_domain' => 'nullable|url',
            'handling_fee_fixed' => 'nullable|integer|min:0',
            'handling_fee_percent' => 'nullable|numeric|between:0.1,100'
        ], [
            'name.required' => __('显示名称不能为空'),
            'payment.required' => __('网关参数不能为空'),
            'config.required' => __('配置参数不能为空'),
            'notify_domain.url' => __('自定义通知域名格式有误'),
            'handling_fee_fixed.integer' => __('固定手续费格式有误'),
            'handling_fee_percent.between' => __('百分比手续费范围须在0.1-100之间')
        ]);
        if ($request->input('id')) {
            $payment = Payment::find($request->input('id'));
            if (!$payment) throw new PanelError('admin_payment_missing');
            try {
                $payment->update($params);
            } catch (\Exception $e) {
                throw new PanelError('admin_save_failed');
            }
            return response([
                'data' => true
            ]);
        }
        $params['uuid'] = Helper::randomChar(8);
        if (!Payment::create($params)) {
            throw new PanelError('admin_save_failed');
        }
        return response([
            'data' => true
        ]);
    }

    public function drop(Request $request)
    {
        $payment = Payment::find($request->input('id'));
        if (!$payment) throw new PanelError('admin_payment_missing');
        return response([
            'data' => $payment->delete()
        ]);
    }


    public function sort(Request $request)
    {
        $request->validate([
            'ids' => 'required|array'
        ], [
            'ids.required' => __('参数有误'),
            'ids.array' => __('参数有误')
        ]);
        DB::beginTransaction();
        foreach ($request->input('ids') as $k => $v) {
            if (!Payment::find($v)->update(['sort' => $k + 1])) {
                DB::rollBack();
                throw new PanelError('admin_save_failed');
            }
        }
        DB::commit();
        return response([
            'data' => true
        ]);
    }
}
