@if ($accountSync)
<template id="account-preferences-template">
    <dialog class="account-prefs" aria-labelledby="prefs-title" data-testid="account-preferences">
        <form>
            <h2 id="prefs-title" data-text="title"></h2>
            <p data-text="scope"></p>
            <fieldset hidden>
                @foreach (['language', 'timeZone', 'dateFormat', 'hourCycle'] as $name)
                    @if (config('frontend.preferences.' . ($name === 'language' ? 'language' : 'display')) === true)
                    <label>
                        <span data-text="{{ $name }}"></span>
                        <select class="ant-input" name="{{ $name }}" data-testid="personal-{{ $name }}">
                            <option value="unset" data-text="unset" disabled></option>
                            <option value="site" data-text="site"></option>
                            @if ($name === 'timeZone')
                                @foreach (DateTimeZone::listIdentifiers() as $zone)
                                    <option dir="ltr" value="{{ $zone }}">{{ $zone }}</option>
                                @endforeach
                            @elseif ($name === 'dateFormat')
                                <option value="YMD">YYYY-MM-DD</option>
                                <option value="DMY">DD-MM-YYYY</option>
                                <option value="MDY">MM-DD-YYYY</option>
                            @elseif ($name === 'hourCycle')
                                <option value="h23" data-text="h23"></option>
                                <option value="h12" data-text="h12"></option>
                            @endif
                        </select>
                    </label>
                    @endif
                @endforeach
                @if (config('frontend.preferences.display') === true)
                    <p data-text="zoneRequired" hidden></p>
                @endif
                <div class="prefs-preview" aria-live="polite">
                    <div><span data-text="siteSample"></span><div class="prefs-sample" data-testid="personal-site"></div></div>
                    <div><span data-text="sample"></span><div class="prefs-sample" data-testid="personal-preview"></div></div>
                </div>
                <button type="button" class="ant-btn ant-btn-link" data-text="reset" data-testid="personal-reset"></button>
            </fieldset>
            <div role="alert"></div>
            <div role="status"></div>
            <div class="prefs-actions">
                <button type="button" class="ant-btn" data-text="reload" data-testid="personal-reload" hidden></button>
                <button type="button" class="ant-btn" data-text="cancel" data-testid="personal-cancel"></button>
                <button type="submit" class="ant-btn ant-btn-primary" data-text="save" data-testid="personal-save" disabled></button>
            </div>
        </form>
    </dialog>
</template>
@endif
