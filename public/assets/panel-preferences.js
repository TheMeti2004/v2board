// Loaded before either UI. Resolving a preference never persists one.
(function () {
    'use strict';
    const policy = window.settings?.preferences;
    if (policy?.version !== 1 || !['admin', 'user'].includes(policy.panel)) return;

    const key = 'v2board.' + policy.panel + '.language.v1';
    const features = policy.features;
    const registry = policy.locales;
    const enabled = Array.isArray(policy.enabled) ? policy.enabled : [];
    if (!registry?.['en-US'] || !enabled.includes('en-US') || !policy.display) return;
    const codes = Object.keys(registry).filter(code => enabled.includes(code));
    const accountForPanel = account =>
        features?.account === true && account?.panel === policy.panel ? account : null;

    function read(name) {
        try { return window.localStorage.getItem(name); }
        catch { return null; }
    }

    function legacy(available) {
        if (policy.readLegacy !== true) return null;
        if (policy.panel === 'admin') return read('v2board.admin.locale');
        try {
            const cookie = /(?:^|;\s*)i18n=([^;]+)/.exec(document.cookie)?.[1];
            if (available.includes(cookie)) return cookie;
        } catch { /* Cookies and storage can be blocked independently. */ }
        return read('umi_locale');
    }

    // Until every dictionary ships, a caller can restrict the menu to its translated codes.
    function language(translated = codes, account = window.panelAccount?.current()) {
        if (features?.language !== true) return null;
        const available = codes.filter(code => translated.includes(code));
        const fallback = available.includes(policy.default) ? policy.default : 'en-US';
        const names = Object.fromEntries(available.map(code => [code, registry[code].name]));
        const personal = accountForPanel(account)?.language;
        let choice = personal === null ? 'site' : available.includes(personal) ? personal : read(key);
        let mode = 'site';
        let locale = fallback;
        if (choice === null) {
            choice = legacy(available);
            if (available.includes(choice)) {
                mode = 'legacy';
                locale = choice;
            }
        } else if (choice === 'auto') {
            mode = 'auto';
            const browser = navigator.languages?.length ? navigator.languages : [navigator.language];
            locale = browser.find(code => available.includes(code)) ?? fallback;
        } else if (available.includes(choice)) {
            mode = 'manual';
            locale = choice;
        }
        return { locale, mode, names, dir: registry[locale].dir };
    }

    // The explicit site value prevents a stale cookie from reappearing after reset.
    function chooseLanguage(value) {
        if (features?.language !== true || ![...codes, 'auto', 'site'].includes(value)) return false;
        try {
            window.localStorage.setItem(key, value);
            return true;
        } catch { return false; }
    }

    function validZone(zone) {
        if (zone === 'UTC') return true;
        if (typeof zone !== 'string' || zone.startsWith('Etc/') || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/.test(zone)) return false;
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: zone });
            return true;
        } catch { return false; }
    }

    function display(account = window.panelAccount?.current()) {
        if (features?.display !== true) return null;
        const site = policy.display;
        const personal = accountForPanel(account)?.display;
        const zone = validZone(personal?.timeZone) ? personal.timeZone : null;
        // Upgraded installations keep each screen's old clock until a zone is chosen.
        if (site.preserveLegacy && !zone) return null;
        return {
            timeZone: zone ?? (validZone(site.timeZone) ? site.timeZone : 'UTC'),
            calendar: 'gregory',
            dateFormat: ['YMD', 'DMY', 'MDY'].includes(personal?.dateFormat) ? personal.dateFormat : site.dateFormat,
            hourCycle: ['h12', 'h23'].includes(personal?.hourCycle) ? personal.hourCycle : site.hourCycle,
        };
    }

    window.panelPreferences = { language, chooseLanguage, display };
})();
