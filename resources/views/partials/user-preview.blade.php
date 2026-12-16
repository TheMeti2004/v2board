<script>
(function () {
    const assets = @json($preview);
    function enabled() {
        const path = location.hash.split('?')[0].replace(/^#\/?/, '').replace(/\/$/, '');
        return /^(?:login|register|forgetpassword|dashboard|profile|node|traffic|invite|knowledge|(?:plan|ticket)(?:\/[1-9]\d{0,9})?|order(?:\/[\w-]+)?)?$/.test(path);
    }
    const preview = enabled();
    let leaving = false;

    function fallback() {
        if (leaving) return;
        leaving = true;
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
        if (enabled() !== preview) {
            event.stopImmediatePropagation();
            leaving = true;
            location.reload();
        } else if (preview) {
            window.dispatchEvent(new Event('user:navigate'));
        }
    }, true);

    function load(tag, property, url) {
        return new Promise(function (resolve, reject) {
            const node = document.createElement(tag);
            if (tag === 'link') node.rel = 'stylesheet';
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
        const locales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'vi-VN', 'ko-KR', 'fa-IR'];
        const files = locales.map(lang => 'i18n/' + lang + '.js');
        files.push('vendors.async.js', 'components.async.js', 'umi.js');
        files.reduce(function (ready, file) {
            return ready.then(() => load('script', 'src', base + file + version));
        }, Promise.resolve()).then(loadCustom, fallback);
        return;
    }
    const color = window.settings.theme.color;
    if (!['green', 'darkblue', 'black', 'default'].includes(color)) return fallback();
    const styles = [base + 'theme/' + color + '.css', ...assets.css].map(url => load('link', 'href', url));
    Promise.all([import(assets.entry), ...styles]).then(function ([app]) {
        if (leaving || !enabled()) return;
        app.mount();
        loadCustom();
    }).catch(fallback);
})();
</script>
