<?php

namespace App\Http\Requests\Admin;

class UserScope extends UserFetch
{
    public function authorize()
    {
        $mode = config('frontend.admin');
        return $mode === 'new' || ($mode === 'preview' && app()->environment('local', 'testing'));
    }

    public function rules()
    {
        $rules = parent::rules();
        $rules['filter'] = 'required|array|min:1';
        $rules['filter.*.value'] = ['required', 'string', 'regex:/[^\s%_]/u'];
        if (!$this->route('operation')) {
            $rules['action'] = 'required|in:ban,allDel,sendMail';
        } else {
            $rules['total'] = 'required|integer|min:1';
            $rules['scope'] = 'required|string|size:48|alpha_num';
            if ($this->route('operation') === 'sendMail') {
                $rules += (new UserSendMail())->rules();
            }
        }
        return $rules;
    }

    public function digest(array $ids): string
    {
        $actor = $this->input('user.id');
        $action = $this->route('operation') ?: $this->input('action');
        return hash('sha256', json_encode([$actor, $action, $this->input('filter'), $ids], JSON_THROW_ON_ERROR));
    }
}
