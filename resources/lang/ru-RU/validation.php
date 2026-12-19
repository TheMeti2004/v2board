<?php

return [
    'required' => 'Заполните поле «:attribute».',
    'present' => 'Передайте поле «:attribute».',
    'required_if' => 'Заполните поле «:attribute», если «:other» имеет значение :value.',
    'required_unless' => 'Заполните поле «:attribute», если значение «:other» отличается от :values.',
    'email' => 'Введите действительный адрес электронной почты.',
    'url' => 'Введите корректный URL в поле «:attribute».',
    'boolean' => 'В поле «:attribute» укажите true или false.',
    'array' => 'В поле «:attribute» передайте массив.',
    'numeric' => 'Введите число в поле «:attribute».',
    'integer' => 'Введите целое число в поле «:attribute».',
    'string' => 'В поле «:attribute» введите текст.',
    'digits' => 'Поле «:attribute» должно содержать :digits цифр.',
    'in' => 'Недопустимое значение поля «:attribute».',
    'regex' => 'Неверный формат поля «:attribute».',
    'alpha_num' => 'В поле «:attribute» допускаются только буквы и цифры.',
    'min' => [
        'numeric' => 'Минимальное значение поля «:attribute» — :min.',
        'string' => 'В поле «:attribute» должно быть не менее :min символов.',
        'array' => 'Минимальное число элементов в поле «:attribute» — :min.',
    ],
    'max' => [
        'numeric' => 'Максимальное значение поля «:attribute» — :max.',
        'string' => 'В поле «:attribute» допустимо не более :max символов.',
        'array' => 'Максимальное число элементов в поле «:attribute» — :max.',
    ],
    'between' => [
        'numeric' => 'Введите значение от :min до :max в поле «:attribute».',
    ],
    'size' => [
        'string' => 'Поле «:attribute» должно содержать ровно :size символов.',
    ],
    'gt' => [
        'numeric' => 'Значение поля «:attribute» должно быть больше :value.',
    ],
    'attributes' => [
        'email' => 'Электронная почта',
        'email_code' => 'Код подтверждения',
        'password' => 'Пароль',
        'period' => 'Период оплаты',
        'plan_id' => 'Идентификатор тарифа',
        'message' => 'Сообщение',
        'subject' => 'Тема',
        'level' => 'Приоритет',
        'started_at' => 'Начало',
        'ended_at' => 'Окончание',
        'amount' => 'Сумма',
        'id' => 'Идентификатор',
        'name' => 'Название',
    ],
];
