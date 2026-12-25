<script>
(function () {
    const assets = @json($preview);
    function enabled() {
        const path = location.hash.split('?')[0].replace(/^#\/?/, '').replace(/\/$/, '');
        return /^(?:login|register|forgetpassword|dashboard|profile|node|traffic|invite|knowledge|(?:plan|ticket)(?:\/[1-9]\d{0,9})?|order(?:\/[\w-]+)?)?$/.test(path);
    }
    const preview = !!assets && enabled();
    const ready = window.panelAccount?.ready ?? Promise.resolve();
    let leaving = false;

    function fallback() {
        if (leaving) return;
        leaving = true;
        if (!preview) return window.panelLoadFailed();
        const url = new URL(location.href);
        url.searchParams.set('ui', 'legacy');
        location.replace(url.href);
    }

    window.addEventListener('hashchange', function (event) {
        if (leaving) return;
        if (preview && !window.dispatchEvent(new Event('user:leave', { cancelable: true }))) {
            event.stopImmediatePropagation();
            history.replaceState(history.state, '', event.oldURL);
            return;
        }
        if (assets && enabled() !== preview) {
            event.stopImmediatePropagation();
            leaving = true;
            location.reload();
        } else if (preview) {
            window.dispatchEvent(new Event('user:navigate'));
        }
    }, true);

    const integrity = @json($legacyIntegrity);
    function load(tag, property, url) {
        return new Promise(function (resolve, reject) {
            const node = document.createElement(tag);
            if (tag === 'link') node.rel = 'stylesheet';
            const digest = integrity[url.split('?')[0]];
            if (digest) node.integrity = digest;
            node.onload = resolve;
            node.onerror = reject;
            node[property] = url;
            document.head.appendChild(node);
        });
    }

    const base = window.settings.assets_path + '/';
    const version = '?v=' + encodeURIComponent(window.settings.version);
    const custom = @json(file_exists(public_path("/theme/{$theme}/assets/custom.js")));
    function loadCustom() {
        if (custom && !leaving) load('script', 'src', base + 'custom.js' + version);
    }
    if (!preview) {
        const locales = window.settings.i18n.slice();
        const files = locales.map(lang => 'i18n/' + lang + '.js');
        files.push('legacy-customer.js', 'vendors.async.js', 'components.async.js', 'umi.js');
        files.reduce(function (chain, file) {
            if (file === 'vendors.async.js') {
                for (const url of [
                    '/assets/legacy-language.js?v={{(@filemtime(public_path("assets/legacy-language.js")) ?: $version)}}',
                    '/assets/legacy-tables.js?v={{(@filemtime(public_path("assets/legacy-tables.js")) ?: $version)}}',
                    '/assets/legacy-accessibility.js?v={{(@filemtime(public_path("assets/legacy-accessibility.js")) ?: $version)}}'
                ]) chain = chain.then(() => load('script', 'src', url));
            }
            const query = file === 'legacy-customer.js'
                ? '?v={{(@filemtime(public_path("theme/default/assets/legacy-customer.js")) ?: $version)}}'
                : version;
            return chain.then(() => load('script', 'src', base + file + query));
        }, ready).then(() => load('script', 'src', '/theme/default/assets/legacy-commerce.js?v={{(@filemtime(public_path("theme/default/assets/legacy-commerce.js")) ?: $version)}}'))
            .then(loadCustom, fallback);
        return;
    }
    const color = window.settings.theme.color;
    if (!['green', 'darkblue', 'black', 'default'].includes(color)) return fallback();
    const styles = [base + 'theme/' + color + '.css', ...assets.css].map(url => load('link', 'href', url));
    Promise.all([ready.then(() => import(assets.entry)), ...styles]).then(function ([app]) {
        if (leaving || !enabled()) return;
        app.mount();
        loadCustom();
    }, fallback).catch(window.panelLoadFailed);
})();
</script>
