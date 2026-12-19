<?php

return [
    'required' => '请填写:attribute。',
    'present' => '缺少字段:attribute。',
    'required_if' => '当:other为:value时，请填写:attribute。',
    'required_unless' => '除非:other为:values，否则请填写:attribute。',
    'email' => '请输入有效的邮箱地址。',
    'url' => '请为:attribute输入有效的网址。',
    'boolean' => ':attribute必须为真或假。',
    'array' => ':attribute必须是数组。',
    'numeric' => ':attribute必须是数字。',
    'integer' => ':attribute必须是整数。',
    'string' => ':attribute必须是字符串。',
    'digits' => ':attribute必须为:digits位数字。',
    'in' => '选择的:attribute无效。',
    'regex' => ':attribute格式不正确。',
    'alpha_num' => ':attribute只能包含字母和数字。',
    'min' => [
        'numeric' => ':attribute不能小于:min。',
        'string' => ':attribute至少需要:min个字符。',
        'array' => ':attribute至少需要:min项。',
    ],
    'max' => [
        'numeric' => ':attribute不能大于:max。',
        'string' => ':attribute最多允许:max个字符。',
        'array' => ':attribute最多允许:max项。',
    ],
    'between' => [
        'numeric' => ':attribute必须在:min和:max之间。',
    ],
    'size' => [
        'string' => ':attribute必须包含:size个字符。',
    ],
    'gt' => [
        'numeric' => ':attribute必须大于:value。',
    ],
    'attributes' => [
        'email' => '邮箱',
        'email_code' => '验证码',
        'password' => '密码',
        'period' => '订阅周期',
        'plan_id' => '套餐编号',
        'message' => '消息',
        'subject' => '主题',
        'level' => '优先级',
        'started_at' => '开始时间',
        'ended_at' => '结束时间',
        'amount' => '金额',
        'id' => '编号',
        'name' => '名称',
    ],
];
