// The legacy Ant tabs assume LTR offsets and can clip the active title on return.
// Use native scrolling for the settings bar and leave form state and saving to Ant.
(function () {
    'use strict';
    const { rtl, t } = window.adminI18n;

    function connect(tabs) {
        const bar = tabs.querySelector('[role="tablist"]');
        const strip = bar.querySelector('.ant-tabs-nav-scroll');
        const left = bar.querySelector('.ant-tabs-tab-prev');
        const right = bar.querySelector('.ant-tabs-tab-next');
        tabs.classList.add('legacy-settings-tabs');
        const languages = document.createElement('div');
        let unmount;
        if (window.mountLanguageSettings) {
            tabs.append(languages);
            unmount = window.mountLanguageSettings(languages, value => { dirty = value; });
        }

        // Ant renders these controls as spans. Give them button semantics and keys.
        left.setAttribute('role', 'button');
        right.setAttribute('role', 'button');
        left.setAttribute('aria-label', t(rtl ? '下一页' : '上一页'));
        right.setAttribute('aria-label', t(rtl ? '上一页' : '下一页'));

        function setDisabled(arrow, disabled) {
            arrow.setAttribute('aria-disabled', disabled);
            arrow.tabIndex = disabled ? -1 : 0;
        }

        function arrows() {
            const offset = Math.abs(strip.scrollLeft);
            const start = offset <= 1;
            const end = offset + strip.clientWidth >= strip.scrollWidth - 1;
            setDisabled(left, rtl ? end : start);
            setDisabled(right, rtl ? start : end);
        }

        function reveal() {
            const active = bar.querySelector('[aria-selected="true"]');
            if (!active) return;
            languages.hidden = active !== bar.querySelector('[role="tab"]');
            const view = strip.getBoundingClientRect();
            const box = active.getBoundingClientRect();
            if (box.left < view.left) strip.scrollBy(box.left - view.left, 0);
            else if (box.right > view.right) strip.scrollBy(box.right - view.right, 0);
            arrows();
        }

        function navigate(event) {
            if (event.altKey || event.metaKey || event.ctrlKey) return;
            if (event.target === left || event.target === right) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    event.target.click();
                }
                return;
            }
            const items = Array.from(bar.querySelectorAll('[role="tab"]'));
            const index = items.findIndex(item => item.getAttribute('aria-selected') === 'true');
            const count = items.length;
            if (index < 0) return;
            const step = rtl ? -1 : 1;
            let next;
            switch (event.key) {
                case 'ArrowLeft': next = (index + count - step) % count; break;
                case 'ArrowRight': next = (index + count + step) % count; break;
                case 'Home': next = 0; break;
                case 'End': next = count - 1; break;
                default: return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (next === index) reveal();
            else items[next].click();
        }

        function page(event) {
            const arrow = event.target.closest('.ant-tabs-tab-prev, .ant-tabs-tab-next');
            if (!arrow) {
                if (event.target.closest('[role="tab"][aria-selected="true"]')) reveal();
                return;
            }
            event.stopPropagation();
            if (arrow.getAttribute('aria-disabled') === 'true') return;
            strip.scrollBy(arrow === left ? -strip.clientWidth : strip.clientWidth, 0);
        }

        bar.addEventListener('keydown', navigate, true);
        bar.addEventListener('click', page, true);
        strip.addEventListener('scroll', arrows);
        const selected = new MutationObserver(reveal);
        selected.observe(bar, { subtree: true, attributeFilter: ['aria-selected'] });
        const resize = new ResizeObserver(reveal);
        resize.observe(strip);
        resize.observe(strip.firstElementChild);
        reveal();
        return function () {
            selected.disconnect();
            unmount?.();
            languages.remove();
            dirty = false;
            resize.disconnect();
            strip.removeEventListener('scroll', arrows);
            bar.removeEventListener('keydown', navigate, true);
            bar.removeEventListener('click', page, true);
            tabs.classList.remove('legacy-settings-tabs');
        };
    }

    // The legacy router can render, replace or remove the tabs without a reload.
    const root = document.getElementById('root');
    let dirty = false;
    function leave(event) {
        if (!dirty) return;
        if (!window.confirm(t(window.settings.preferences?.features.display
            ? '放弃未保存的设置并离开？' : '离开并放弃语言更改？'))) event.preventDefault();
        else dirty = false;
    }
    window.addEventListener('admin:leave-plans', leave);
    window.addEventListener('beforeunload', event => {
        if (!dirty) return;
        event.preventDefault();
        event.returnValue = true;
    });
    let current, disconnect;
    function sync() {
        const tabs = root.querySelector('#main-container .ant-tabs-line');
        if (tabs === current) return;
        if (disconnect) disconnect();
        current = tabs;
        disconnect = tabs && connect(tabs);
    }
    const mount = new MutationObserver(sync);
    function route(event) {
        if (dirty && event && !window.dispatchEvent(new Event('admin:leave-plans', { cancelable: true }))) {
            event.stopImmediatePropagation();
            history.replaceState(history.state, '', event.oldURL);
            return;
        }
        mount.disconnect();
        if (disconnect) disconnect();
        current = disconnect = null;
        if (!/^#\/config\/system\/?(?:\?|$)/.test(location.hash)) return;
        mount.observe(root, { childList: true, subtree: true });
        sync();
    }
    window.addEventListener('hashchange', route);
    route();
})();
