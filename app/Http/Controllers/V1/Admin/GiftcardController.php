<?php

namespace App\Http\Controllers\V1\Admin;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\GiftcardGenerate;
use App\Models\Giftcard;
use App\Utils\Helper;
use App\Support\CodeExport;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class GiftcardController extends Controller
{
    public function fetch(Request $request)
    {
        $current = $request->input('current', 1);
        $pageSize = max($request->input('pageSize', 10), 10);
        $sortType = in_array($request->input('sort_type'), ['ASC', 'DESC']) ? $request->input('sort_type') : 'DESC';
        $sort = $request->input('sort', 'id');
        
        $builder = Giftcard::orderBy($sort, $sortType);
        $total = $builder->count();
        $giftcards = $builder->forPage($current, $pageSize)->get();

        return response([
            'data' => $giftcards,
            'total' => $total
        ]);
    }

    public function generate(GiftcardGenerate $request)
    {
        if ($request->input('generate_count')) {
            return $this->multiGenerate($request);
        }

        $params = $request->validated();
        unset($params['generate_count']);
        if ($request->input('id') && !isset($params['code'])) unset($params['code']);
        if (!$request->input('id')) {
            if (!isset($params['code'])) {
                $params['code'] = Helper::randomChar(16);
            }
            if (!Giftcard::create($params)) {
                throw new PanelError('admin_gift_create_failed');
            }
        } else {
            $giftcard = Giftcard::find($request->input('id'));
            if (!$giftcard) {
                throw new PanelError('admin_gift_missing', 404);
            }
            try {
                $giftcard->update($params);
            } catch (\Exception $e) {
                throw new PanelError('admin_gift_save_failed');
            }
        }

        return response([
            'data' => true
        ]);
    }

    private function multiGenerate(GiftcardGenerate $request)
    {
        $giftcards = [];
        $giftcard = $request->validated();
        $giftcard['created_at'] = $giftcard['updated_at'] = time();
        unset($giftcard['generate_count']);
        
        for ($i = 0; $i < $request->input('generate_count'); $i++) {
            do {
                $giftcard['code'] = Helper::randomChar(16);
            } while (Giftcard::where('code', $giftcard['code'])->exists());
            array_push($giftcards, $giftcard);
        }
        DB::beginTransaction();
        try {
            if (!Giftcard::insert($giftcards)) {
                throw new PanelError('admin_bulk_gift_failed');
            }
            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            if ($e instanceof PanelError) throw $e;
            throw new PanelError('admin_gift_create_failed');
        }
        $giftcardvalue = $giftcard['value'] ?? 0;
        $data = "名称,类型,数值,开始时间,结束时间,可用次数,礼品卡卡密,生成时间\r\n";
        foreach ($giftcards as $giftcard) {
            $type = ['', '金额', '时长', '流量', '重置', '套餐'][$giftcard['type']];
            $value = ['', round($giftcardvalue/100, 2), $giftcardvalue . '天', $giftcardvalue . 'GB', '-', $giftcardvalue . '天'][$giftcard['type']];
            $startTime = date('Y-m-d H:i:s', $giftcard['started_at']);
            $endTime = date('Y-m-d H:i:s', $giftcard['ended_at']);
            $limitUse = $giftcard['limit_use'] ?? '不限制';
            $createTime = date('Y-m-d H:i:s', $giftcard['created_at']);
            $data .= CodeExport::row([
                $giftcard['name'], $type, $value, $startTime, $endTime, $limitUse,
                $giftcard['code'], $createTime
            ]);
        }

        return response($data, 200, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function drop(Request $request)
    {
        $giftcardId = $request->input('id');
        if (empty($giftcardId)) {
            throw new PanelError('admin_gift_not_found', 400);
        }

        $giftcard = Giftcard::find($giftcardId);
        if (!$giftcard) {
            throw new PanelError('admin_gift_missing', 404);
        }

        if (!$giftcard->delete()) {
            throw new PanelError('admin_delete_failed');
        }

        return response([
            'data' => true
        ]);
    }
}
