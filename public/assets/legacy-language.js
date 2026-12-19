// Compatibility entry for the two bundled Umi / webpack 4 applications.
// Run before the original entry, without changing browser storage or vendor files.
(function () {
    'use strict';
    const settings = window.settings;
    const policy = settings.preferences;
    const selected = window.panelPreferences?.language();
    const admin = policy?.panel === 'admin';
    if (!selected && !admin) return;

    function install(module, exports, load) {
        const factories = load.m;
        function extend(id, configure) {
            const factory = factories[id];
            if (!factory) return;
            factories[id] = function (module, exports, require) {
                factory.call(this, module, exports, require);
                configure(module.exports, require);
            };
        }

        // This lookup serves article metadata in admin and the picker in user.
        extend('tI4l', labels => {
            labels.a.i18nText = admin
                ? Object.fromEntries(settings.articleLanguages.map(code => [code, policy.locales[code].name]))
                : selected.names;
        });
        if (!selected) return;

        const { locale, names } = selected;
        // Scope the headers to the API client's own import of the request helper.
        const client = factories.t3Un;
        if (client) factories.t3Un = function (module, exports, require) {
            function localImport(id) {
                const original = require(id);
                if (id !== 'Hg0r') return original;
                return { ...original, b(url, options) {
                    const target = new URL(url, location.href);
                    if (target.origin === location.origin && target.pathname.startsWith('/api/v1/')) {
                        options.headers['Content-Language'] = locale;
                        options.headers['X-V2Board-Panel'] = policy.panel;
                    }
                    return original.b(url, options);
                } };
            }
            Object.setPrototypeOf(localImport, require);
            client.call(this, module, exports, localImport);
        };
        if (admin) {
            // The bundled admin date picker ships English and Chinese names.
            if (locale === 'fa-IR' || locale === 'ru-RU') {
                extend('ERIh', (_, require) => calendarNames(require('wd/R'), locale));
            }
            return;
        }

        // Umi's startup tries to persist a browser guess. Only a picker action
        // should persist a choice, in the same panel-specific key as Preview.
        extend('LLXN', intl => {
            intl.getLocale = () => locale;
            intl.setLocale = () => {};
        });
        extend('TEnU', picker => {
            picker.a.prototype.set = function (next) {
                if (next !== locale && window.panelAccount?.pick(next)) return;
                if (next !== locale && Object.hasOwn(names, next)
                    && window.panelPreferences.chooseLanguage(next)) location.reload();
            };
        });

        // The user router encloses its locale registry. Supply the active
        // messages at its provider boundary, before React mounts the children.
        extend('i4x8', (router, require) => {
            const prototype = router.default.prototype;
            const render = prototype.render;
            prototype.render = function () {
                const element = render.call(this);
                const provider = element.type.prototype;
                if (provider?.getAppLocale) {
                    const [antd, data] = componentLanguage(locale, require);
                    require('LLXN').addLocaleData(data);
                    window.g_lang = locale;
                    window.g_langSeparator = '-';
                    const messages = { ...settings.i18n['en-US'], ...settings.i18n[locale] };
                    provider.getAppLocale = () => ({ locale, messages, antd });
                    prototype.render = render;
                }
                return element;
            };
        });
    }

    function calendarNames(moment, locale) {
        function names(field, length, count) {
            const formatter = new Intl.DateTimeFormat(locale, {
                [field]: length, calendar: 'gregory', timeZone: 'UTC'
            });
            // 1 January 2023 was a Sunday. Moment indexes weekdays from Sunday.
            return Array.from({ length: count }, (_, i) => formatter.format(
                field === 'month' ? Date.UTC(2023, i, 1) : Date.UTC(2023, 0, i + 1)
            ));
        }
        moment.defineLocale(locale.toLowerCase(), {
            parentLocale: 'en',
            months: names('month', 'long', 12), monthsShort: names('month', 'short', 12),
            weekdays: names('weekday', 'long', 7), weekdaysShort: names('weekday', 'short', 7),
            weekdaysMin: names('weekday', locale === 'ru-RU' ? 'short' : 'narrow', 7)
        });
    }

    function componentLanguage(code, require) {
        if (code === 'zh-CN') return [require('FcfS'), require('dVHv')];
        if (code === 'fa-IR') return [require('4uwy'), require('CU4T')];
        const en = require('bMEk');
        if (code === 'en-US') return [en, require('PTt1')];
        const base = en.default || en;
        const cardinal = new Intl.PluralRules('ru');
        const ordinal = new Intl.PluralRules('ru', { type: 'ordinal' });
        return [{
            ...base, locale: 'ru',
            Pagination: {
                items_per_page: '/ стр.', jump_to: 'Перейти к', jump_to_confirm: 'ОК', page: 'Страница',
                prev_page: 'Предыдущая страница', next_page: 'Следующая страница',
                prev_5: 'На 5 страниц назад', next_5: 'На 5 страниц вперёд',
                prev_3: 'На 3 страницы назад', next_3: 'На 3 страницы вперёд'
            },
            Empty: { description: 'Нет данных' },
            Table: { ...base.Table, emptyText: 'Нет данных', filterTitle: 'Фильтр', filterConfirm: 'ОК', filterReset: 'Сбросить' },
            Modal: { okText: 'ОК', cancelText: 'Отмена', justOkText: 'ОК' },
            Popconfirm: { okText: 'ОК', cancelText: 'Отмена' }
        }, [
            { locale: 'ru', pluralRuleFunction: (n, isOrdinal) => (isOrdinal ? ordinal : cardinal).select(n) },
            { locale: 'ru-RU', parentLocale: 'ru' }
        ]];
    }

    const queue = window.webpackJsonp = window.webpackJsonp || [];
    queue.push([[], { panelLanguageEntry: install }, [['panelLanguageEntry']]]);
})();
