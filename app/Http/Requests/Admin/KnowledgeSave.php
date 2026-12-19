<?php

namespace App\Http\Requests\Admin;

use App\Models\Knowledge;
use App\Support\PanelPreferences;
use Illuminate\Foundation\Http\FormRequest;

class KnowledgeSave extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array
     */
    public function rules()
    {
        return [
            'category' => 'required',
            'language' => ['bail', 'required', 'string', function ($attribute, $value, $fail) {
                if (in_array($value, PanelPreferences::forPanel('user')['enabled'], true)) return;
                // Only an existing article can retain its original retired language.
                $id = $this->input('id');
                if (is_scalar($id) && ctype_digit((string) $id) && (int) $id > 0
                    && Knowledge::whereKey($id)->value('language') === $value) return;
                $fail(__('Select an available article language'));
            }],
            'title' => 'required',
            'body' => 'required'
        ];
    }

    public function messages()
    {
        return [
            'title.required' => __('标题不能为空'),
            'category.required' => __('分类不能为空'),
            'body.required' => __('内容不能为空'),
            'language.required' => __('语言不能为空')
        ];
    }
}
