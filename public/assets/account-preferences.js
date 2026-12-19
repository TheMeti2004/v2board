// The same account UI is used by both React versions. No account data is
// written to cookies, browser storage, the public bootstrap or the guest picker.
(function () {
    'use strict';
    const policy = window.settings.preferences;
    if (!policy.features.account || !window.panelPreferences) return;
    const panel = policy.panel;
    const admin = panel === 'admin';
    const labels = {
        title: ['Language and time', 'زبان و زمان', '语言与时间', 'Язык и время'],
        scope: ['Saved for this account and panel on all devices. Changes apply when the page reloads.',
            'تنظیمات این حساب و این پنل در همهٔ دستگاه‌ها ذخیره می‌شود. تغییرات با بارگذاری دوبارهٔ صفحه اعمال می‌شوند.',
            '设置仅适用于此账户的当前面板，在所有设备上生效。保存后页面将重新加载。',
            'Настройки этого аккаунта и панели действуют на всех устройствах после перезагрузки страницы.'],
        language: ['Language', 'زبان', '语言', 'Язык'],
        timeZone: ['Display time zone', 'منطقهٔ زمانی نمایش', '显示时区', 'Часовой пояс'],
        dateFormat: ['Date format (Gregorian)', 'قالب تاریخ میلادی', '日期格式（公历）', 'Формат даты (григорианский)'],
        hourCycle: ['Time format', 'قالب ساعت', '时间格式', 'Формат времени'],
        h23: ['24-hour', '۲۴ ساعته', '24小时制', '24-часовой'],
        h12: ['12-hour (AM/PM)', '۱۲ ساعته (AM/PM)', '12小时制', '12-часовой (AM/PM)'],
        unset: ['No saved choice', 'انتخابی ذخیره نشده', '尚未设置', 'Не задано'],
        site: ['Use site setting', 'استفاده از تنظیم سایت', '使用网站设置', 'Как на сайте'],
        reset: ['Use site settings for all', 'بازنشانی همه به تنظیمات سایت', '全部使用网站设置', 'Вернуть настройки сайта'],
        siteSample: ['Site', 'سایت', '网站', 'Сайт'],
        sample: ['Preview', 'پیش‌نمایش', '预览', 'Предпросмотр'],
        now: ['Now', 'اکنون', '现在', 'Сейчас'],
        zoneRequired: ['Choose a time zone to apply date and time formats.', 'برای اعمال قالب تاریخ و ساعت، منطقهٔ زمانی را انتخاب کنید.', '请选择时区以应用日期和时间格式。', 'Выберите часовой пояс, чтобы применить форматы даты и времени.'],
        expiration: ['Expiry', 'انقضا', '到期时间', 'Окончание'],
        legacy: ['Existing display', 'نمایش فعلی', '保留原有显示方式', 'Прежнее отображение'],
        save: ['Save', 'ذخیره', '保存', 'Сохранить'],
        cancel: ['Cancel', 'انصراف', '取消', 'Отмена'],
        reload: ['Reload settings', 'بازخوانی تنظیمات', '重新加载设置', 'Обновить настройки'],
        retryPanel: ['Retry loading the panel', 'تلاش دوباره برای بارگذاری پنل', '重新加载面板', 'Загрузить панель ещё раз'],
        discard: ['Reload and discard your changes?', 'تغییرات کنار گذاشته و تنظیمات بازخوانی شوند؟', '放弃修改并重新加载？', 'Обновить и отменить изменения?'],
        busy: ['Please wait…', 'کمی صبر کنید…', '请稍候…', 'Подождите…'],
        unavailable: ['Account sync is unavailable. Try again later.', 'همگام‌سازی حساب در دسترس نیست. بعداً دوباره تلاش کنید.', '暂时无法同步，请稍后重试。', 'Синхронизация недоступна. Повторите позже.'],
        conflict: ['Settings changed elsewhere. Your draft is intact. Reload to review.',
            'تنظیمات در جای دیگری تغییر کرده است. پیش‌نویس شما حفظ شده. برای بررسی بازخوانی کنید.',
            '其他设备已修改设置。草稿已保留，请重新加载。', 'Настройки изменились на другом устройстве. Черновик сохранён. Обновите данные.'],
        uncertain: ['Could not confirm the save. Reload settings before trying again.',
            'ذخیره تأیید نشد. قبل از تلاش دوباره تنظیمات را بازخوانی کنید.',
            '无法确认保存结果，请先重新加载。', 'Сохранение не подтверждено. Сначала обновите настройки.'],
        invalid: ['Check your choices and reload the page if site settings changed.',
            'گزینه‌ها را بررسی کنید. اگر تنظیمات سایت تغییر کرده صفحه را دوباره بارگذاری کنید.',
            '请检查选项。如果网站设置已更改，请刷新页面。', 'Проверьте выбор. Если настройки сайта изменились, перезагрузите страницу.'],
    };
    const t = (key, locale = document.documentElement.lang) =>
        labels[key][['en-US', 'fa-IR', 'zh-CN', 'ru-RU'].indexOf(locale)] || labels[key][0];
    const session = () => {
        try { return localStorage.getItem('authorization'); } catch { return null; }
    };
    const initial = session();
    const lifetime = new AbortController();
    const same = () => !lifetime.signal.aborted && initial === session();
    const endpoint = '/api/v1/' + (admin ? window.settings.secure_path : 'user') + '/preferences';
    let personal;
    // Keep an explicitly refreshed draft source separate from the running UI's locale.
    let editor;
    let active;
    let navigated = false;

    async function request(patch) {
        if (!initial || !same()) throw new Error('Session changed');
        const response = await fetch(endpoint, {
            method: patch ? 'POST' : 'GET',
            headers: { Accept: 'application/json', Authorization: initial, 'X-V2Board-Panel': panel,
                ...(patch && { 'Content-Type': 'application/json' }) },
            mode: 'same-origin', redirect: 'error', cache: 'no-store',
            signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(patch ? 15000 : 5000)]),
            body: patch && JSON.stringify(patch),
        });
        if (!response.ok) throw response;
        const { data } = await response.json();
        if (!same() || data?.panel !== panel || !/^[a-f0-9]{64}$/.test(data.version)) {
            throw new Error('Preferences unavailable');
        }
        return data;
    }

    // The existing entries initialize labels at module evaluation time. Resolve the
    // session before importing them, or proceed with guest/site settings on failure.
    const ready = initial ? request().then(data => {
        if (same()) editor = personal = data;
    }).catch(() => {
        // A missing table or a network failure must not block the rest of the panel.
    }).finally(sessionChanged) : Promise.resolve();

    function sessionChanged() {
        if (navigated || same()) return;
        navigated = true;
        lifetime.abort();
        editor = personal = undefined;
        active?.close();
        // Recreate module-local locale, layout and time state for the next identity.
        location.reload();
    }
    window.addEventListener('hashchange', sessionChanged, true);
    window.addEventListener('storage', event => {
        if (event.key === 'authorization' || event.key === null) sessionChanged();
    });
    for (const event of ['user:logout', 'admin:session-ended']) {
        window.addEventListener(event, () => queueMicrotask(sessionChanged));
    }
    window.addEventListener('pageshow', event => { if (event.persisted) sessionChanged(); });

    function open(language) {
        if (!initial || !same() || active) return;
        const dialog = document.getElementById('account-preferences-template').content.firstElementChild.cloneNode(true);
        const form = dialog.querySelector('form');
        const fields = dialog.querySelector('fieldset');
        const controls = Array.from(fields.querySelectorAll('select'));
        const error = form.querySelector('[role=alert]');
        const status = form.querySelector('[role=status]');
        const button = name => form.querySelector('[data-text=' + name + ']');
        const save = button('save');
        const reload = button('reload');
        let saved = editor, pending = false, stale = false;
        const now = Math.floor(Date.now() / 1000);

        for (const item of form.querySelectorAll('[data-text]')) item.textContent = t(item.dataset.text);
        const languages = form.elements.namedItem('language');
        if (languages) {
            for (const code of policy.enabled) languages.add(new Option(policy.locales[code].name, code));
        }
        const zone = form.elements.namedItem('timeZone');
        if (zone) {
            for (const option of Array.from(zone.options).slice(2)) {
                try { new Intl.DateTimeFormat('en-US', {timeZone: option.value}); }
                catch { option.disabled = true; }
            }
        }

        function value(data, key) {
            return key === 'language' ? data?.language : data?.display?.[key];
        }
        function changes() {
            const diff = {};
            if (!saved) return diff;
            for (const control of controls) {
                const key = control.name;
                if (control.value === 'unset' || !control.value) continue;
                const next = control.value === 'site' ? null : control.value;
                if (value(saved, key) === next) continue;
                if (key === 'language') diff.language = next;
                else (diff.display ??= {})[key] = next;
            }
            return diff;
        }
        function sample(target, draft, code) {
            const data = window.panelPreferences.display(draft);
            const locale = code || document.documentElement.lang;
            target.lang = locale;
            target.dir = policy.locales[locale]?.dir || 'ltr';
            const parts = languages ? [policy.locales[locale]?.name] : [];
            if (zone && !data) parts.push(t('legacy', locale));
            target.textContent = parts.join(' · ');
            if (!data) return;
            for (const [label, stamp] of [['now', now], ['expiration', now + 2592000]]) {
                const line = document.createElement('div');
                const time = document.createElement('bdi');
                time.dir = 'ltr';
                time.textContent = window.panelTime.format(stamp, 'full', data);
                line.append(t(label, locale) + ' ', time);
                target.append(line);
            }
        }
        function update() {
            const diff = changes();
            const draft = { ...saved, ...diff, panel, display: { ...saved?.display, ...diff.display } };
            const dirty = Object.keys(diff).length > 0;
            save.disabled = !dirty || stale || pending || !saved;
            reload.hidden = !stale;
            reload.disabled = pending;
            button('cancel').disabled = pending;
            fields.disabled = pending;
            form.setAttribute('aria-busy', String(pending));
            if (zone) {
                const legacy = policy.display.preserveLegacy && !draft.display.timeZone;
                fields.querySelector('[data-text=zoneRequired]').hidden = !legacy;
                for (const name of ['hourCycle', 'dateFormat']) {
                    const control = form.elements.namedItem(name);
                    for (const option of Array.from(control.options).slice(2)) option.disabled = legacy;
                }
            }
            const [site, preview] = fields.querySelectorAll('.prefs-preview > div > .prefs-sample');
            sample(site, {panel}, languages ? policy.default : document.documentElement.lang);
            sample(preview, draft, window.panelPreferences.language(undefined, draft)?.locale);
        }
        function restore() {
            for (const input of controls) {
                const current = value(saved, input.name);
                input.value = current === undefined ? 'unset' : current === null ? 'site' : current;
            }
            if (language && languages) languages.value = language;
            language = null;
            fields.hidden = false;
            update();
        }

        async function run(write) {
            if (pending || (write && save.disabled)) return;
            const patch = changes();
            pending = true;
            status.textContent = t('busy');
            error.textContent = '';
            update();
            try {
                const latest = await request(write ? { version: saved.version, ...patch } : undefined);
                if (!same() || active !== dialog) return;
                if (write) {
                    const confirmed = await request();
                    if (!same() || active !== dialog) return;
                    if (latest.version !== confirmed.version) throw { status: 409 };
                    for (const key of ['language', ...Object.keys(patch.display ?? {})]) {
                        if (value(patch, key) !== undefined && value(patch, key) !== value(confirmed, key)) {
                            throw new Error('Save not confirmed');
                        }
                    }
                    saved = confirmed;
                    dialog.close();
                    location.reload();
                    return;
                }
                stale = false;
                editor = saved = latest;
                restore();
            } catch (reason) {
                if (!same() || active !== dialog) return;
                stale = reason.status !== 422;
                if (stale) editor = undefined;
                error.textContent = t(reason.status === 409 ? 'conflict' : reason.status === 422 ? 'invalid'
                    : write ? 'uncertain' : 'unavailable');
            } finally {
                sessionChanged();
                if (active === dialog && same()) {
                    status.textContent = '';
                    pending = false;
                    update();
                }
            }
        }

        active = dialog;
        document.body.append(dialog);
        dialog.addEventListener('close', () => {
            if (active === dialog) active = undefined;
            dialog.remove();
        });
        dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
        button('cancel').onclick = () => dialog.close();
        button('reset').onclick = () => {
            for (const input of controls) input.value = 'site';
            update();
        };
        reload.onclick = () => {
            if (!Object.keys(changes()).length || confirm(t('discard'))) run(false);
        };
        fields.onchange = update;
        form.onsubmit = event => {
            event.preventDefault();
            if (!window.dispatchEvent(new Event(admin ? 'admin:leave-plans' : 'user:leave', {cancelable:true}))) return;
            run(true);
        };
        if (saved) restore();
        dialog.showModal();
        if (!saved) run(false);
    }

    function trigger(h) {
        if (!initial || !same()) return null;
        return h('button', { type:'button', 'data-testid':'personal-open', 'aria-haspopup':'dialog',
            className: admin ? 'dropdown-item account-preferences-link' : 'ant-btn profile-preferences',
            onClick: () => open() }, h('i', { className:'fa fa-globe', 'aria-hidden':true }), ' ', t('title'));
    }

    window.panelAccount = {
        ready, trigger, current: () => same() ? personal : undefined,
        loadFailed() {
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'ant-btn ant-btn-primary';
            retry.textContent = t('retryPanel', window.panelPreferences.language()?.locale);
            retry.onclick = () => location.reload();
            document.getElementById('root').append(retry);
        },
        pick(code) {
            if (!policy.features.language || !same() || (!personal && !editor) || !policy.enabled.includes(code)) return false;
            open(code);
            return true;
        }
    };

    // Keep the compiled bundles untouched. Only the admin account dropdown and the
    // default customer profile import this local React adapter in the pinned Umi builds.
    function install(module, exports, load) {
        const id = admin ? 'Bl7J' : 'DQfm';
        const page = load.m[id];
        if (!page || !initial) return;
        load.m[id] = function (module, exports, require) {
            function localImport(name) {
                const original = require(name);
                if (name !== 'q1tI') return original;
                const h = original.createElement;
                return { ...original, createElement(type, props, ...children) {
                    if (admin && props?.['aria-labelledby'] === 'page-header-user-dropdown') {
                        children.unshift(h('div', { className:'px-2 pt-2' }, trigger(h)));
                    } else if (!admin && props?.className === 'content content-full') {
                        children.unshift(trigger(h));
                    }
                    return h(type, props, ...children);
                } };
            }
            Object.setPrototypeOf(localImport, require);
            page.call(this, module, exports, localImport);
        };
    }
    const queue = window.webpackJsonp = window.webpackJsonp || [];
    queue.push([[], { accountPreferenceEntry: install }, [['accountPreferenceEntry']]]);
})();
