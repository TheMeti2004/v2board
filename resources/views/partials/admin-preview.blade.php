<script>
(function () {
    const assets = @json($preview);
    const isPlan = () => /^#\/plan\/?(?:\?|$)/.test(location.hash);
    const preview = isPlan();
    let leaving = false;

    function fallback() {
        if (leaving) return;
        leaving = true;
        const url = new URL(location.href);
        url.searchParams.set('ui', 'legacy');
        location.replace(url.href);
    }

    // Hashes never reach PHP. Reload only when switching between the two applications.
    window.addEventListener('hashchange', function (event) {
        if (isPlan() !== preview) {
            event.stopImmediatePropagation();
            if (preview && !window.dispatchEvent(new Event('admin:leave-plans', { cancelable: true }))) {
                history.replaceState(history.state, '', event.oldURL);
                syncPlanPage();
                return;
            }
            leaving = true;
            location.reload();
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
        }, Promise.resolve()).catch(fallback);
        return;
    }

    const styles = assets.css.map(function (url) { return load('link', 'href', url); });
    Promise.all([import(assets.entry), ...styles]).then(function ([app]) {
        if (!leaving && isPlan()) app.mount();
    }).catch(fallback);
})();
</script>
