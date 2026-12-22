// The original bundle has no source entry for its HTML language or form labels.
(function () {
    'use strict';
    const root = document.documentElement;
    const languages = window.settings.i18n;
    function legacyLocale() {
        const cookie = /(?:^|;\s*)i18n=([^;]+)/.exec(document.cookie)?.[1];
        const saved = localStorage.getItem('umi_locale');
        const browser = navigator.language;
        const detected = { en: 'en-US', zh: 'zh-CN', ja: 'ja-JP', vi: 'vi-VN', ko: 'ko-KR' };
        const code = [cookie, detected[browser.split('-')[0]], saved, browser].find(code => languages.includes(code)) || 'zh-CN';
        if (cookie && !languages.includes(cookie)) document.cookie = 'i18n=; Max-Age=0; Path=/; SameSite=Lax';
        localStorage.setItem('umi_locale', code);
        return code;
    }
    const selection = window.panelPreferences?.language();
    const locale = selection?.locale ?? legacyLocale();
    root.lang = locale;
    root.dir = locale === 'fa-IR' ? 'rtl' : 'ltr';
    root.classList.add('user-legacy');
    const text = languages[locale];

    function label(input, id, title, autocomplete) {
        if (input.dataset.customerLabel) return;
        input.dataset.customerLabel = id;
        input.id = input.id || 'customer-' + id;
        input.autocomplete = autocomplete;
        input.dir = 'ltr';
        const group = input.parentElement;
        const tag = group.querySelector('label') || document.createElement('label');
        tag.htmlFor = input.id;
        tag.textContent = title;
        if (!tag.isConnected) group.insertBefore(tag, input);
    }

    function passwordForm(container, profile) {
        const fields = [...container.querySelectorAll('input[type="password"]')];
        if (!fields.length) return;
        const login = fields.length === 1;
        const recovery = profile || location.hash.startsWith('#/forgetpassword');
        if (profile) label(fields.shift(), 'old', text['旧密码'], 'current-password');
        const [password, confirm] = fields;
        if (!password) return;
        label(password, 'password', text[recovery ? '新密码' : '密码'], login ? 'current-password' : 'new-password');
        if (!confirm || confirm.dataset.customerLabel) return;
        const repeat = text[recovery ? '确认新密码' : '确认密码'];
        label(confirm, 'confirm', repeat, 'new-password');
        if (recovery) password.placeholder = text['新密码'];
        confirm.placeholder = repeat;

        // Keep the bundle's own requests and verification flow for valid forms.
        const action = profile ? confirm.closest('.row').querySelector('button.ant-btn-primary')
            : container.querySelector('button.font-w400');
        if (!action) return;
        const error = document.createElement('div');
        error.id = 'customer-password-error';
        error.className = 'password-error';
        error.setAttribute('role', 'alert');
        function clear() {
            error.remove();
            confirm.removeAttribute('aria-invalid');
            confirm.removeAttribute('aria-describedby');
        }
        function check(event) {
            if (password.value === confirm.value) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            error.textContent = text[recovery ? '两次新密码输入不同' : '两次密码输入不同'];
            confirm.after(error);
            confirm.setAttribute('aria-invalid', 'true');
            confirm.setAttribute('aria-describedby', error.id);
            confirm.focus();
        }
        action.addEventListener('click', check, true);
        for (const field of [password, confirm]) {
            field.addEventListener('input', clear);
            field.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.isComposing) check(event);
            }, true);
        }
    }

    function enhance() {
        const shell = document.getElementById('page-container');
        if (root.dir === 'rtl' && shell?.classList.contains('sidebar-o') && !shell.classList.contains('sidebar-r')) {
            shell.classList.add('sidebar-r');
        }
        // The invite counter appends a literal Chinese classifier outside the dictionary.
        if (location.hash === '#/invite' && !/^(zh|ja)-/.test(locale)) {
            for (const row of document.querySelectorAll('#main-container .block-content.pb-3 > div')) {
                const suffix = row.lastElementChild?.lastChild;
                if (row.firstElementChild?.textContent === text['已注册用户数'] && suffix?.nodeValue === '人') {
                    suffix.nodeValue = '';
                }
            }
        }
        // The original article list renders no element after an empty response.
        const search = selection && document.querySelector('.v2board-knowledge-search-bar');
        if (search) {
            const results = search.parentElement;
            const previous = results.querySelector('[data-empty-articles]');
            if (results.querySelector('.spinner-grow, .list-group')) {
                previous?.remove();
            } else if (!previous) {
                const message = document.createElement('p');
                message.dataset.emptyArticles = '';
                message.className = 'text-center py-4';
                message.setAttribute('role', 'status');
                message.textContent = text[search.querySelector('input')?.value ? '未找到匹配文章' : '当前语言暂无文章'];
                results.append(message);
            }
        }
        const auth = document.querySelector('.v2board-auth-box');
        if (auth) {
            for (const input of auth.querySelectorAll('input[type="text"].form-control')) {
                if (input.placeholder === text['邮箱']) label(input, 'email', text['邮箱'], 'username');
                else if (input.placeholder === text['邮箱验证码']) label(input, 'code', text['邮箱验证码'], 'one-time-code');
                else if (input.placeholder) label(input, 'invite', input.placeholder, 'off');
            }
            passwordForm(auth, false);
        } else if (location.hash.split('?')[0] === '#/profile') {
            const profile = document.querySelector('#main-container input[type="password"]')?.closest('.row');
            if (profile) passwordForm(profile, true);
        }
    }

    function start() {
        const app = document.getElementById('root');
        const observer = new MutationObserver(changes => {
            if (changes.some(change => change.type === 'childList' || change.target.id === 'page-container')) enhance();
        });
        observer.observe(app, { subtree: true, childList: true, attributeFilter: ['class'] });
        enhance();
    }

    // Account sync can load the original entry after DOMContentLoaded.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
