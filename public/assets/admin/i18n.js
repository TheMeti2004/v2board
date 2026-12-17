// Keep the admin preference independent of the customer panel's umi_locale.
window.adminI18n = (function () {
    'use strict';

    const storageKey = 'v2board.admin.locale';
    const names = { 'en-US': 'English', 'fa-IR': 'فارسی', 'zh-CN': '简体中文' };
    const messages = Object.create(null);
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    let locale = 'en-US';
    try {
        const saved = window.localStorage.getItem(storageKey);
        if (has(names, saved)) locale = saved;
    } catch (error) {
        // Storage can be disabled by the browser.
    }

    const rtl = locale === 'fa-IR';
    document.documentElement.lang = locale;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';

    function register(code, translations) {
        messages[code] = translations;
    }

    // Only call for static UI labels and known server messages, never record values.
    function t(key) {
        if (locale === 'zh-CN' || typeof key !== 'string') return key;
        const current = messages[locale];
        const fallback = messages['en-US'];
        if (current && has(current, key)) return current[key];
        return fallback && has(fallback, key) ? fallback[key] : key;
    }

    function change(event) {
        const next = event.target.value;
        if (next === locale || !has(names, next)) return;
        // Ask the settings form before persisting a preference that triggers a reload.
        if (/^#\/config\/system\/?(?:\?|$)/.test(window.location.hash) &&
            !window.dispatchEvent(new Event('admin:leave-plans', { cancelable: true }))) {
            event.target.value = locale;
            return;
        }
        try {
            window.localStorage.setItem(storageKey, next);
        } catch (error) {
            event.target.value = locale;
            window.alert(t('无法保存语言'));
            return;
        }
        // The bundled app initializes menu labels and table columns only once.
        window.location.reload();
    }

    function picker(h) {
        const label = t('界面语言');
        return h('label', { className: 'admin-language', title: label },
            h('i', { className: 'fa fa-globe', 'aria-hidden': true }),
            h('span', { 'aria-hidden': true }, names[locale]),
            h('i', { className: 'fa fa-angle-down', 'aria-hidden': true }),
            h('select', { value: locale, 'aria-label': label, onChange: change },
                Object.keys(names).map(code =>
                    h('option', { key: code, value: code, lang: code }, names[code])
                )
            )
        );
    }

    // Ant Design's locale is a tree of strings, arrays and date picker options.
    function componentLocale(source) {
        if (Array.isArray(source)) return source.map(componentLocale);
        if (source && typeof source === 'object') {
            const result = {};
            for (const key of Object.keys(source)) {
                result[key] = key === 'locale' ? locale.replace('-', '_') : componentLocale(source[key]);
            }
            return result;
        }
        return t(source);
    }

    function editor(module) {
        const Editor = module.default;
        if (rtl) {
            Editor.addLocale('faIR', {
                clearTip: 'همه محتوا پاک شود؟', btnHeader: 'عنوان', btnClear: 'پاک کردن',
                btnBold: 'پررنگ', btnItalic: 'مورب', btnUnderline: 'زیرخط', btnStrikethrough: 'خط‌خورده',
                btnUnordered: 'فهرست نشانه‌دار', btnOrdered: 'فهرست شماره‌دار', btnQuote: 'نقل‌قول',
                btnLineBreak: 'خط جدید', btnInlineCode: 'کد درون متن', btnCode: 'بلوک کد',
                btnTable: 'جدول', btnImage: 'تصویر', btnLink: 'لینک', btnUndo: 'واگرد',
                btnRedo: 'انجام دوباره', btnFullScreen: 'تمام‌صفحه', btnExitFullScreen: 'خروج از تمام‌صفحه',
                btnModeEditor: 'ویرایشگر', btnModePreview: 'پیش‌نمایش', btnModeAll: 'ویرایشگر و پیش‌نمایش',
                selectTabMap: 'عملکرد کلید Tab', tab: 'تب', spaces: 'فاصله'
            });
        }
        Editor.useLocale(locale.replace('-', ''));
        return module;
    }

    return { locale, rtl, register, t, picker, componentLocale, editor };
})();
