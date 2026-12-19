<?php

namespace App\Http\Controllers\V1\Admin;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\NoticeSave;
use App\Models\Notice;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class NoticeController extends Controller
{
    public function fetch(Request $request)
    {
        return response([
            'data' => Notice::orderBy('id', 'DESC')->get()
        ]);
    }

    public function save(NoticeSave $request)
    {
        $data = $request->only([
            'title',
            'content',
            'img_url',
            'tags'
        ]);
        if (!$request->input('id')) {
            if (!Notice::create($data)) {
                throw new PanelError('admin_save_failed');
            }
        } else {
            try {
                Notice::find($request->input('id'))->update($data);
            } catch (\Exception $e) {
                throw new PanelError('admin_save_failed');
            }
        }
        return response([
            'data' => true
        ]);
    }



    public function show(Request $request)
    {
        if (empty($request->input('id'))) {
            throw new PanelError('admin_bad_parameters');
        }
        $notice = Notice::find($request->input('id'));
        if (!$notice) {
            throw new PanelError('admin_notice_missing');
        }
        $notice->show = $notice->show ? 0 : 1;
        if (!$notice->save()) {
            throw new PanelError('admin_save_failed');
        }

        return response([
            'data' => true
        ]);
    }

    public function drop(Request $request)
    {
        if (empty($request->input('id'))) {
            throw new PanelError('admin_invalid_parameters');
        }
        $notice = Notice::find($request->input('id'));
        if (!$notice) {
            throw new PanelError('admin_notice_missing');
        }
        if (!$notice->delete()) {
            throw new PanelError('admin_delete_failed');
        }
        return response([
            'data' => true
        ]);
    }
}
