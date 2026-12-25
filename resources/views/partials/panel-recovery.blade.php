{{-- Self-contained so a broken legacy bundle or stylesheet cannot hide recovery. --}}
<script>
(function () {
    let failed = false;
    function show() {
        const locale = window.panelPreferences?.language()?.locale || document.documentElement.lang;
        const messages = {
            'en-US': ['The panel could not load.', 'Retry loading the panel'],
            'fa-IR': ['پنل بارگذاری نشد.', 'تلاش دوباره برای بارگذاری پنل'],
            'zh-CN': ['面板加载失败。', '重新加载面板'],
            'ru-RU': ['Не удалось загрузить панель.', 'Загрузить панель ещё раз']
        };
        const language = Object.hasOwn(messages, locale) ? locale : 'en-US';
        const [message, action] = messages[language];
        const box = document.createElement('main');
        box.id = 'panel-load-error';
        box.lang = language;
        box.dir = language === 'fa-IR' ? 'rtl' : 'ltr';
        box.style.cssText = 'max-width:28rem;margin:18vh auto;padding:24px;text-align:center;background:#fff;color:#343a40;font:16px/1.6 system-ui,sans-serif;border-radius:4px';
        const alert = document.createElement('p');
        alert.setAttribute('role', 'alert');
        alert.textContent = message;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = action;
        retry.style.cssText = 'padding:10px 18px;font:inherit;color:#fff;background:#0665d0;border:0;border-radius:4px;cursor:pointer';
        retry.onclick = () => location.reload();
        box.append(alert, retry);
        document.body.replaceChildren(box);
        retry.focus();
    }
    window.panelLoadFailed = function () {
        if (failed) return;
        failed = true;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', show, {once:true});
        } else show();
    };
    // Only the startup dependencies explicitly marked in the default templates.
    // Custom scripts, images and API failures must never restart an application.
    window.addEventListener('error', event => {
        if (event.target?.hasAttribute?.('data-panel-required')) window.panelLoadFailed();
    }, true);
})();
</script>
