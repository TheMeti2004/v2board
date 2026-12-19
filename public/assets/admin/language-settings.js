// Shared by the two Site tabs. Only this editor owns its controls and requests.
window.mountLanguageSettings = function (host, onDirty) {
    'use strict';
    const { t, translate, locale } = window.adminI18n;
    const { preferences, secure_path: path } = window.settings;
    const registry = preferences.locales;
    const codes = Object.keys(registry);
    const panels = preferences.features?.language ? ['admin', 'user'] : [];
    const lifetime = new AbortController();
    const session = localStorage.getItem('authorization');
    host.replaceChildren(document.getElementById('language-settings-template').content.cloneNode(true));
    const section = host.querySelector('.panel-languages');
    const policies = section.querySelector('.language-policies');
    const clock = policies.querySelector('.display-clock');
    const controls = Array.from(policies.querySelectorAll('[data-clock]'));
    const now = Math.floor(Date.now() / 1000);
    if (clock) {
        for (const option of controls[0].options) {
            if (!option.value) continue;
            try { new Intl.DateTimeFormat('en-US', { timeZone: option.value }); }
            catch { option.disabled = true; }
        }
    }
    const status = section.querySelector('[role=status]');
    const error = section.querySelector('[role=alert]');
    const [reload, cancel, save] = section.querySelectorAll('.language-actions button');
    for (const item of section.querySelectorAll('[data-label]')) item.textContent = t(item.dataset.label);

    let saved;
    let pending = false;
    let stale = false;
    let dirty = false;

    async function request(patch) {
        if (!session || localStorage.getItem('authorization') !== session) throw new Error('Session changed');
        const url = new URL('/api/v1/' + path + '/config/' + (patch ? 'save' : 'fetch?key=panel_preferences'), location.origin);
        const response = await fetch(url, {
            method: patch ? 'POST' : 'GET',
            headers: {
                Accept: 'application/json', Authorization: session,
                'Content-Language': locale, 'X-V2Board-Panel': 'admin',
                ...(patch && { 'Content-Type': 'application/json' })
            },
            body: patch && JSON.stringify({ panel_preferences: patch }),
            mode: 'same-origin', cache: 'no-store', redirect: 'error',
            signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(30000)])
        });
        if (!response.ok) throw response;
        const { data } = await response.json();
        if (localStorage.getItem('authorization') !== session) throw new Error('Session changed');
        return data;
    }

    async function read() {
        const value = (await request())?.panel_preferences;
        if (!/^[a-f0-9]{64}$/.test(value?.version) || typeof value.operationalTimeZone !== 'string') {
            throw new Error('Invalid settings response');
        }
        for (const panel of panels) {
            const policy = value[panel];
            const enabled = policy?.enabled;
            if (!Array.isArray(enabled) || !enabled.includes('en-US') || !enabled.includes(policy.default) ||
                !enabled.every(code => codes.includes(code)) || new Set(enabled).size !== enabled.length) {
                throw new Error('Invalid language policy');
            }
            // Compare sets in registry order even if an earlier installer used another order.
            policy.enabled = codes.filter(code => enabled.includes(code));
        }
        if (clock && (!value.display || controls.some(control => {
            const id = value.display[control.dataset.clock];
            return !Array.from(control.options).some(option => option.value === id && !option.disabled);
        }))) throw new Error('Invalid display policy');
        return value;
    }

    function preview(node, display) {
        // The dashboard and order pages on an upgrade used the browser zone.
        // Show that reference explicitly without storing it as a new site policy.
        const sample = display.preserveLegacy
            ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, dateFormat: 'YMD', hourCycle: 'h23' }
            : display;
        node.querySelector('p').hidden = !display.preserveLegacy;
        node.querySelectorAll('bdi').forEach((label, index) => {
            label.textContent = window.panelTime.format(now + index * 30 * 86400, 'full', sample);
        });
    }

    function clockChanges() {
        const before = saved.display;
        const draft = { ...before, preserveLegacy: !controls[0].value };
        const diff = {};
        for (const control of controls) {
            const key = control.dataset.clock;
            control.disabled = key !== 'timeZone' && draft.preserveLegacy;
            if (draft.preserveLegacy) continue;
            draft[key] = control.value;
            if (before[key] !== draft[key]) diff[key] = draft[key];
        }
        if (draft.preserveLegacy !== before.preserveLegacy) diff.timeZone = controls[0].value || null;
        const [site, proposed] = clock.querySelector('.clock-preview').children;
        preview(site, before);
        preview(proposed, draft);
        return diff;
    }

    // Reading the form also refreshes its local sample. Never change the live picker or storage.
    function changes() {
        const patch = {};
        if (!saved) return patch;
        for (const group of policies.querySelectorAll('[data-policy]')) {
            const panel = group.dataset.policy;
            const before = saved[panel];
            const enabled = Array.from(group.querySelectorAll('input:checked'), input => input.value);
            const select = group.querySelector('select');
            const code = enabled.includes(select.value) ? select.value : 'en-US';
            if (Array.from(select.options, option => option.value).join() !== enabled.join()) {
                select.replaceChildren(...enabled.map(id => new Option(registry[id].name, id)));
            }
            select.value = code;
            const sample = group.querySelector('output');
            sample.lang = code;
            sample.dir = registry[code].dir;
            sample.textContent = translate('登录您的账户', code);
            const diff = {};
            if (enabled.join() !== before.enabled.join()) diff.enabled = enabled;
            if (code !== before.default) diff.default = code;
            if (Object.keys(diff).length) patch[panel] = diff;
        }
        if (clock) {
            const diff = clockChanges();
            if (Object.keys(diff).length) patch.display = diff;
        }
        return patch;
    }

    function update() {
        dirty = Object.keys(changes()).length > 0;
        section.setAttribute('aria-busy', String(pending));
        for (const group of policies.querySelectorAll('fieldset')) group.disabled = pending;
        save.disabled = !dirty || stale || pending;
        cancel.disabled = !dirty || pending;
        reload.hidden = !stale;
        reload.disabled = pending;
        onDirty(dirty);
    }

    function restore() {
        for (const group of policies.querySelectorAll('[data-policy]')) {
            const policy = saved[group.dataset.policy];
            for (const input of group.querySelectorAll('input')) input.checked = policy.enabled.includes(input.value);
            const select = group.querySelector('select');
            select.replaceChildren(new Option(registry[policy.default].name, policy.default));
        }
        for (const control of controls) {
            const key = control.dataset.clock;
            control.value = key === 'timeZone' && saved.display.preserveLegacy ? '' : saved.display[key];
        }
        section.querySelector('.language-clock bdi').textContent = saved.operationalTimeZone;
        policies.hidden = false;
        update();
    }

    async function run(write) {
        if (pending || (write && (stale || !dirty))) return;
        const patch = write && changes();
        pending = true;
        error.textContent = '';
        status.textContent = t('正在加载');
        update();
        try {
            if (write && await request({ version: saved.version, ...patch }) !== true) {
                throw new Error('Unconfirmed save');
            }
            const latest = await read();
            if (lifetime.signal.aborted) return;
            if (write) {
                if (clock) {
                    const expected = { ...saved.display, ...patch.display };
                    const preserve = patch.display?.timeZone === null || (saved.display.preserveLegacy && !patch.display?.timeZone);
                    if (latest.display.preserveLegacy !== preserve || (!preserve &&
                        controls.some(({ dataset: { clock: key } }) => latest.display[key] !== expected[key]))) {
                        throw new Error('Display read-back mismatch');
                    }
                }
                for (const panel of panels) {
                    const expected = { ...saved[panel], ...patch[panel] };
                    if (expected.default !== latest[panel].default || expected.enabled.join() !== latest[panel].enabled.join()) {
                        throw new Error('Read-back mismatch');
                    }
                }
            }
            stale = false;
            saved = latest;
            restore();
            status.textContent = write ? t(clock ? '设置已保存。下次加载页面时生效。' : '语言设置已保存。下次加载页面时生效。') : '';
        } catch (reason) {
            if (lifetime.signal.aborted) return;
            stale = reason.status !== 422 || !write;
            status.textContent = '';
            error.textContent = t(reason.status === 409 ? (clock ? '设置已更改。草稿已保留，请重新加载。' : '语言设置已更改。草稿已保留，请重新加载。')
                : [401, 403].includes(reason.status) ? '您无权更改语言设置。'
                : reason.status === 422 ? (clock ? '请检查所选设置。' : '请选择有效的默认语言。')
                : write ? '无法确认保存。请重新加载后检查。' : clock ? '无法加载设置。' : '无法加载语言设置。');
        } finally {
            pending = false;
            if (!lifetime.signal.aborted) update();
        }
    }

    policies.addEventListener('change', () => {
        status.textContent = '';
        if (!stale) error.textContent = '';
        update();
    });
    cancel.addEventListener('click', () => {
        status.textContent = '';
        if (!stale) error.textContent = '';
        restore();
    });
    save.addEventListener('click', () => run(true));
    reload.addEventListener('click', () => {
        if (!dirty || window.confirm(t(clock ? '重新加载并放弃未保存的设置？' : '尚未保存。重新加载将丢弃语言草稿，是否继续？'))) run(false);
    });
    run(false);
    return () => {
        lifetime.abort();
        host.replaceChildren();
    };
};
