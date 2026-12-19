{{-- One isolated section for both versions of the Site tab. --}}
<template id="language-settings-template">
    <section class="panel-languages" aria-labelledby="languages-title" data-testid="languages">
        <h3 id="languages-title" data-label="语言与时间"></h3>
        @if (config('frontend.preferences.language') === true)
            <p data-label="英语始终可用。关闭默认语言后将改用英语。"></p>
        @endif
        <div class="language-policies" hidden>
            @if (config('frontend.preferences.language') === true)
            @foreach (['admin' => '管理面板', 'user' => '用户面板'] as $panel => $title)
                <fieldset data-policy="{{$panel}}">
                    <legend data-label="{{$title}}"></legend>
                    <div class="language-options" role="group" aria-labelledby="languages-{{$panel}}-options">
                        <span id="languages-{{$panel}}-options" data-label="可用语言"></span>
                        @foreach (\App\Support\PanelPreferences::forPanel($panel)['locales'] as $code => $language)
                            <label>
                                <input type="checkbox" value="{{$code}}" data-testid="languages-{{$panel}}-{{$code}}"
                                       @disabled($code === 'en-US')>
                                <bdi lang="{{$code}}" dir="{{$language['dir']}}">{{$language['name']}}</bdi>
                            </label>
                        @endforeach
                    </div>
                    <label class="language-default">
                        <span data-label="默认语言"></span>
                        <select class="ant-input" data-testid="languages-{{$panel}}-default"></select>
                    </label>
                    <div class="language-preview">
                        <span data-label="语言预览"></span>
                        <output data-testid="languages-{{$panel}}-preview"></output>
                    </div>
                </fieldset>
            @endforeach
            @endif
            @if (config('frontend.preferences.display') === true)
                <fieldset class="display-clock" data-testid="display-settings">
                    <legend data-label="显示时间"></legend>
                    <div class="clock-options">
                        <label class="language-default">
                            <span data-label="显示时区"></span>
                            <select class="ant-input" dir="ltr" data-clock="timeZone" data-testid="display-zone">
                                @if (config('frontend.install_version') !== '1')
                                    <option value="" data-label="保留原有显示方式"></option>
                                @endif
                                @foreach (DateTimeZone::listIdentifiers() as $zone)
                                    <option value="{{ $zone }}">{{ $zone }}</option>
                                @endforeach
                            </select>
                        </label>
                        <label class="language-default">
                            <span data-label="日期格式（公历）"></span>
                            <select class="ant-input" dir="ltr" data-clock="dateFormat" data-testid="display-date">
                                <option value="YMD">YYYY-MM-DD</option>
                                <option value="DMY">DD-MM-YYYY</option>
                                <option value="MDY">MM-DD-YYYY</option>
                            </select>
                        </label>
                        <label class="language-default">
                            <span data-label="时间格式"></span>
                            <select class="ant-input" data-clock="hourCycle" data-testid="display-hour">
                                <option value="h23" data-label="24小时制"></option>
                                <option value="h12" data-label="12小时制"></option>
                            </select>
                        </label>
                    </div>
                    <div class="clock-preview" aria-live="polite">
                        @foreach (['site' => '当前网站设置', 'draft' => '所选设置'] as $key => $label)
                            <div data-testid="display-{{$key}}">
                                <strong data-label="{{$label}}"></strong>
                                <p data-label="保留原有显示方式"></p>
                                <div><span data-label="现在"></span> <bdi dir="ltr"></bdi></div>
                                <div><span data-label="订阅到期示例"></span> <bdi dir="ltr"></bdi></div>
                            </div>
                        @endforeach
                    </div>
                </fieldset>
            @endif
        </div>
        <div class="language-clock">
            <span data-label="系统时区"></span>
            <bdi dir="ltr" data-testid="languages-zone"></bdi>
            <p data-label="此时区用于报表和续费。更改语言不会影响时间。"></p>
        </div>
        <div class="language-actions">
            <span role="alert"></span>
            <span role="status"></span>
            <button type="button" class="ant-btn" data-testid="languages-reload" data-label="重新加载设置" hidden></button>
            <button type="button" class="ant-btn" data-testid="languages-cancel" data-label="取消" disabled></button>
            <button type="button" class="ant-btn ant-btn-primary" data-testid="languages-save"
                    data-label="{{config('frontend.preferences.display') === true ? '保存设置' : '保存语言设置'}}" disabled></button>
        </div>
    </section>
</template>
