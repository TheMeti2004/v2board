<script>
(function () {
    const assets = @json($preview);
    const inPreview = () => /^(?:#\/?|#\/(?:login|plan|coupon|giftcard|queue|config\/(?:payment|system|theme)|server\/(?:group|manage|route)|user|order|dashboard|notice|knowledge|ticket(?:\/\d+)?)\/?)?(?:\?|$)/.test(location.hash);
    const preview = !!assets && inPreview();
    const ready = window.panelAccount?.ready ?? Promise.resolve();
    let leaving = false;

    function fallback() {
        if (leaving) return;
        leaving = true;
        // The account-aware Legacy loader is already the fallback. Avoid a reload loop.
        if (!assets) return window.panelAccount?.loadFailed();
        const url = new URL(location.href);
        url.searchParams.set('ui', 'legacy');
        location.replace(url.href);
    }

    // Hashes never reach PHP. Reload only when switching between the two applications.
    window.addEventListener('hashchange', function (event) {
        if (preview && !window.dispatchEvent(new Event('admin:leave-plans', { cancelable: true }))) {
            event.stopImmediatePropagation();
            history.replaceState(history.state, '', event.oldURL);
            syncPlanPage();
            return;
        }
        if (assets && inPreview() !== preview) {
            event.stopImmediatePropagation();
            leaving = true;
            location.reload();
        } else if (preview) {
            window.dispatchEvent(new Event('admin:navigate'));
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

    if (!preview) {
        const scripts = @json($legacyScripts);
        scripts.reduce(function (ready, url) {
            return ready.then(function () { return load('script', 'src', url); });
        }, ready).catch(fallback);
        return;
    }

    const styles = assets.css.map(function (url) { return load('link', 'href', url); });
    Promise.all([ready.then(() => import(assets.entry)), ...styles]).then(function ([app]) {
        if (!leaving && inPreview()) app.mount();
    }).catch(fallback);
})();
</script>
