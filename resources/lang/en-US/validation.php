<?php

return [
    'required' => 'The :attribute field is required.',
    'present' => 'The :attribute field must be present.',
    'required_if' => 'The :attribute field is required when :other is :value.',
    'required_unless' => 'The :attribute field is required unless :other is :values.',
    'email' => 'Enter a valid email address.',
    'url' => 'Enter a valid URL for :attribute.',
    'boolean' => 'The :attribute field must be true or false.',
    'array' => 'The :attribute field must be an array.',
    'numeric' => 'The :attribute field must be a number.',
    'integer' => 'The :attribute field must be an integer.',
    'string' => 'The :attribute field must be a string.',
    'digits' => 'The :attribute field must contain :digits digits.',
    'in' => 'The selected :attribute is invalid.',
    'regex' => 'The :attribute format is invalid.',
    'alpha_num' => 'Use only letters and digits in :attribute.',
    'min' => [
        'numeric' => 'The minimum value for :attribute is :min.',
        'string' => 'Enter at least :min characters in :attribute.',
        'array' => 'Select at least :min items for :attribute.',
    ],
    'max' => [
        'numeric' => 'The maximum value for :attribute is :max.',
        'string' => 'Enter at most :max characters in :attribute.',
        'array' => 'Select at most :max items for :attribute.',
    ],
    'between' => [
        'numeric' => 'Enter a value between :min and :max in :attribute.',
    ],
    'size' => [
        'string' => 'Enter exactly :size characters in :attribute.',
    ],
    'gt' => [
        'numeric' => 'The :attribute value must be greater than :value.',
    ],
    'attributes' => [
        'email' => 'email',
        'email_code' => 'verification code',
        'password' => 'password',
        'period' => 'billing period',
        'plan_id' => 'plan ID',
        'message' => 'message',
        'subject' => 'subject',
        'level' => 'priority',
        'started_at' => 'start time',
        'ended_at' => 'end time',
        'amount' => 'amount',
        'id' => 'ID',
        'name' => 'name',
    ],
];
