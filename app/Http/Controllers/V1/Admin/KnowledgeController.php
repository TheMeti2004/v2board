<?php

namespace App\Http\Controllers\V1\Admin;

use App\Exceptions\PanelError;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\KnowledgeSave;
use App\Http\Requests\Admin\KnowledgeSort;
use App\Models\Knowledge;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class KnowledgeController extends Controller
{
    public function fetch(Request $request)
    {
        if ($request->input('id')) {
            $knowledge = Knowledge::find($request->input('id'));
            if (!$knowledge) throw new PanelError('admin_article_missing');
            return response([
                'data' => $knowledge
            ]);
        }
        return response([
            'data' => Knowledge::select(['title', 'id', 'updated_at', 'category', 'show'])
                ->orderBy('sort', 'ASC')
                ->get()
        ]);
    }

    public function getCategory(Request $request)
    {
        return response([
            'data' => array_keys(Knowledge::get()->groupBy('category')->toArray())
        ]);
    }

    public function save(KnowledgeSave $request)
    {
        $params = $request->validated();

        if (!$request->input('id')) {
            if (!Knowledge::create($params)) {
                throw new PanelError('admin_create_failed');
            }
        } else {
            try {
                Knowledge::findOrFail($request->input('id'))->update($params);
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
        $knowledge = Knowledge::find($request->input('id'));
        if (!$knowledge) {
            throw new PanelError('admin_article_missing');
        }
        $knowledge->show = $knowledge->show ? 0 : 1;
        if (!$knowledge->save()) {
            throw new PanelError('admin_save_failed');
        }

        return response([
            'data' => true
        ]);
    }

    public function sort(KnowledgeSort $request)
    {
        DB::beginTransaction();
        try {
            foreach ($request->input('knowledge_ids') as $k => $v) {
                $knowledge = Knowledge::findOrFail($v);
                $knowledge->timestamps = false;
                $knowledge->update(['sort' => $k + 1]);
            }
        } catch (\Exception $e) {
            DB::rollBack();
            throw new PanelError('admin_save_failed');
        }
        DB::commit();
        return response([
            'data' => true
        ]);
    }

    public function drop(Request $request)
    {
        if (empty($request->input('id'))) {
            throw new PanelError('admin_bad_parameters');
        }
        $knowledge = Knowledge::find($request->input('id'));
        if (!$knowledge) {
            throw new PanelError('admin_article_missing');
        }
        if (!$knowledge->delete()) {
            throw new PanelError('admin_delete_failed');
        }

        return response([
            'data' => true
        ]);
    }
}
