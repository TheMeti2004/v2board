// Keep the admin preference independent of the customer panel's umi_locale.
window.adminI18n = (function () {
    'use strict';

    const storageKey = 'v2board.admin.locale';
    const translated = { 'en-US': 'English', 'fa-IR': 'فارسی', 'zh-CN': '简体中文' };
    const selection = window.panelPreferences?.language();
    const names = selection?.names ?? translated;
    const messages = Object.create(null);
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    let locale = selection?.locale ?? 'en-US';
    if (!selection) {
        try {
            const saved = window.localStorage.getItem(storageKey);
            if (has(names, saved)) locale = saved;
        } catch (error) {
            // Storage can be disabled by the browser.
        }
    }

    const rtl = selection ? selection.dir === 'rtl' : locale === 'fa-IR';
    document.documentElement.lang = locale;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';

    function register(code, translations) {
        messages[code] = translations;
    }

    // Only call for static UI labels and known server messages, never record values.
    function t(key) {
        return translate(key, locale);
    }

    function translate(key, code) {
        if (code === 'zh-CN' || typeof key !== 'string') return key;
        const current = messages[code];
        const fallback = messages['en-US'];
        if (current && has(current, key)) return current[key];
        return fallback && has(fallback, key) ? fallback[key] : key;
    }

    function change(event) {
        const next = event.target.value;
        if (next === locale || !has(names, next)) return;
        if (window.panelAccount?.pick(next)) {
            event.target.value = locale;
            return;
        }
        // Ask the settings form before persisting a preference that triggers a reload.
        if (/^#\/config\/system\/?(?:\?|$)/.test(window.location.hash) &&
            !window.dispatchEvent(new Event('admin:leave-plans', { cancelable: true }))) {
            event.target.value = locale;
            return;
        }
        try {
            if (!selection) window.localStorage.setItem(storageKey, next);
            else if (!window.panelPreferences.chooseLanguage(next)) throw Error('Storage unavailable');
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
        if (locale === 'ru-RU') {
            Editor.addLocale('ruRU', {
                clearTip: 'Удалить всё содержимое?', btnHeader: 'Заголовок', btnClear: 'Очистить',
                btnBold: 'Полужирный', btnItalic: 'Курсив', btnUnderline: 'Подчёркнутый', btnStrikethrough: 'Зачёркнутый',
                btnUnordered: 'Маркированный список', btnOrdered: 'Нумерованный список', btnQuote: 'Цитата',
                btnLineBreak: 'Новая строка', btnInlineCode: 'Встроенный код', btnCode: 'Блок кода',
                btnTable: 'Таблица', btnImage: 'Изображение', btnLink: 'Ссылка', btnUndo: 'Отменить',
                btnRedo: 'Повторить', btnFullScreen: 'На весь экран', btnExitFullScreen: 'Выйти из полноэкранного режима',
                btnModeEditor: 'Редактор', btnModePreview: 'Предпросмотр', btnModeAll: 'Редактор и предпросмотр',
                selectTabMap: 'Действие клавиши Tab', tab: 'Табуляция', spaces: 'Пробелы'
            });
        }
        Editor.useLocale(locale.replace('-', ''));
        return module;
    }

    return { locale, rtl, register, t, translate, picker, componentLocale, editor };
})();
