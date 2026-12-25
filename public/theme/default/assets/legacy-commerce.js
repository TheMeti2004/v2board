// The original bundle exposes its Dva store. Reuse its reads and leave all
// order writes, payment callbacks and gateway navigation with the bundle.
(function () {
    'use strict';
    const root = document.documentElement;
    const text = window.settings.i18n[root.lang];
    const membership = {
        'en-US': 'Membership discount', 'fa-IR': 'تخفیف عضویت',
        'ru-RU': 'Скидка участника', 'zh-CN': '会员折扣'
    }[root.lang] || text['折扣'];
    const pendingCheckout = 'v2board:order:pending-checkout';
    let store;
    let lastPath;
    let scheduled = false;

    function replace(node, value) {
        if (node && node.textContent !== value) node.textContent = value;
    }

    function money(config, minor) {
        const unit = String(config.currency ?? '').trim();
        const symbol = String(config.currency_symbol ?? '').trim();
        return [symbol !== unit && symbol, (minor / 100).toFixed(2), unit].filter(Boolean).join(' ');
    }

    function amount(order) {
        const total = Math.max(0, Number(order.total_amount));
        return total + (Number(order.status) === 0 ? 0 : Number(order.handling_amount ?? 0));
    }

    // Keep the text nodes owned by React intact when a price or fee changes.
    function appendUnit(node, unit) {
        if (!node || !unit) return;
        let suffix = node.querySelector('.price-unit');
        if (!suffix) {
            suffix = document.createElement('span');
            suffix.className = 'price-unit';
            node.append(suffix);
        }
        replace(suffix, ' ' + unit);
    }

    function list(main, state, config) {
        const cells = main.querySelectorAll('.ant-table-body tbody tr > td:nth-child(3), .am-list-extra > div > div:first-child');
        cells.forEach((cell, index) => {
            const row = state.orders[index];
            if (!row || !Number.isSafeInteger(amount(row))) return;
            const trade = cell.closest('tr')?.cells[0].textContent;
            if (trade && trade !== row.trade_no) return;
            cell.classList.add('order-price');
            replace(cell, money(config, amount(row)));
        });
    }

    function detail(main, order, config, path) {
        if (!order?.trade_no || path !== '#/order/' + order.trade_no) return;
        const info = [...main.querySelectorAll('.v2board-order-info')].find(element =>
            element.firstElementChild?.lastElementChild?.textContent === order.trade_no);
        if (!info || !Number.isSafeInteger(amount(order))) return;
        info.firstElementChild.lastElementChild.dir = 'ltr';
        // The original detail renders discounts, credits and fees as bare numbers.
        for (const field of info.children) {
            if (field === info.firstElementChild || field === info.lastElementChild ||
                field.classList.contains('order-amount')) continue;
            const value = field.lastElementChild;
            if (/^-?\d+\.\d{2}$/.test(value?.textContent)) {
                value.dir = 'ltr';
                appendUnit(value, config.currency || config.currency_symbol);
            }
        }
        for (const value of main.querySelectorAll('#cashier .text-light .col-4')) {
            if (/^\+\s*\d+\.\d{2}$/.test(value.textContent)) appendUnit(value, config.currency || config.currency_symbol);
        }
        const pending = Number(order.status) === 0;
        let row = info.querySelector('.order-amount');
        if (pending && !order.pre_handling_amount) {
            row?.remove();
            return;
        }
        if (!row) {
            row = document.createElement('div');
            row.className = 'order-amount';
            row.append(document.createElement('span'), document.createElement('span'));
            row.lastElementChild.dir = 'ltr';
            info.insertBefore(row, info.lastElementChild);
        }
        replace(row.firstElementChild, text[pending ? '手续费前金额' : '订单金额']);
        replace(row.lastElementChild, money(config, amount(order)));
        if (Number(order.status) === 4 || order.period === 'deposit') {
            if (Number(order.status) === 4) replace(main.querySelector('.ant-result-title'), text['已折抵']);
            // Converted orders and deposits do not activate a new subscription.
            const subtitle = main.querySelector('.ant-result-subtitle');
            if (subtitle?.textContent === text['订单已支付并开通。']) subtitle.hidden = true;
        }
    }

    // Keep the bundle's symbol, spacing and currency nodes intact.
    function setPrice(element, minor) {
        const price = element && [...element.childNodes].find(node =>
            node.nodeType === Node.TEXT_NODE && /^\d+\.\d{2}$/.test(node.data));
        if (price) price.data = (minor / 100).toFixed(2);
    }

    function adjustment(label, key, title, minor, config) {
        let row = label.parentElement.querySelector('.estimate-' + key);
        if (!minor) {
            row?.remove();
            return;
        }
        if (!row) {
            row = document.createElement('div');
            row.className = 'estimate-' + key + ' row no-gutters py-3 border-bottom border-secondary';
            const name = document.createElement('div');
            const value = document.createElement('bdi');
            name.className = 'col-8';
            value.className = 'col-4 text-right';
            value.dir = 'ltr';
            row.append(name, value);
            label.before(row);
        }
        replace(row.firstElementChild, title);
        replace(row.lastElementChild, '-' + (config.currency_symbol || '') + (minor / 100).toFixed(2));
    }

    function estimate(main, state) {
        const { plan, selectPeriod } = state.plan;
        const price = Number(plan?.[selectPeriod]);
        if (!Number.isSafeInteger(price) || price < 0) return;
        const total = main.querySelector('#cashier .text-light > h1');
        if (!total) return;
        const label = total.previousElementSibling;
        replace(label, text['总计'] + ' (' + text['预估'] + ')');
        // Match PlanDetail/order.ts. Keep the original coupon row and show the
        // remainder of the combined discount so the rows add up to the cent.
        const offer = state.coupon.coupon;
        const account = state.user.userInfo || {};
        const positive = raw => {
            const n = Number(raw);
            return Number.isSafeInteger(n) && n > 0 ? n : 0;
        };
        const member = Math.min(100, positive(account.discount));
        const value = offer.name ? positive(offer.value) : 0;
        const fixed = Number(offer.type) === 1 ? value : 0;
        const percent = Number(offer.type) === 2 ? Math.min(100, value) : 0;
        const coupon = Math.min(price, fixed + Math.round(price * percent / 100));
        const reduction = Math.min(price, fixed + Math.round(price * Math.min(100, percent + member) / 100));
        const active = (state.order.orders || []).filter(order => order.status < 2);
        const refund = active.length === 1 && active[0].status === 0 ? positive(active[0].balance_amount) : 0;
        const wallet = Math.min(price - reduction, positive(account.balance) + refund);
        if (offer.name) setPrice(total.parentElement.querySelector(':scope > div > .row .col-4'), coupon);
        adjustment(label, 'member', membership + ' (' + member + '%)', reduction - coupon, state.comm.config);
        adjustment(label, 'wallet', text['余额支付'], wallet, state.comm.config);
        setPrice(total, price - reduction - wallet);
    }

    function coupon(main, state) {
        const input = main.querySelector('#cashier .v2board-input-coupon');
        const submit = main.querySelector('#cashier .text-light > button.btn-block');
        if (!input || !submit) return;
        const verify = input.nextElementSibling;
        let hint = input.parentElement.querySelector('.coupon-hint');
        if (!hint) {
            hint = document.createElement('div');
            hint.id = 'coupon-hint';
            hint.className = 'coupon-hint';
            hint.setAttribute('role', 'status');
            input.parentElement.append(hint);
            input.setAttribute('aria-label', text['优惠码']);
            input.setAttribute('aria-describedby', hint.id);
            input.autocomplete = 'off';
            input.spellcheck = false;
            input.addEventListener('input', () => {
                delete input.dataset.restrictedPeriod;
                if (store.getState().coupon.coupon.name) store.dispatch({ type: 'coupon/empty' });
                coupon(main, store.getState());
            });
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    verify.click();
                }
            });
            verify.addEventListener('click', () => { input.value = input.value.trim(); }, true);
            // Guard against a click in the same frame as an edit or a period change.
            submit.addEventListener('click', event => {
                if (!verified(input, store.getState())) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    input.focus();
                }
            }, true);
        }
        // The check endpoint validates the plan. The selected billing period
        // must also qualify before the bundle can display a discounted total.
        const periods = state.coupon.coupon.limit_period;
        if (periods?.length && !periods.includes(state.plan.selectPeriod)) {
            input.dataset.restrictedPeriod = state.plan.selectPeriod;
            store.dispatch({ type: 'coupon/empty' });
        }
        const restricted = !!input.dataset.restrictedPeriod && input.dataset.restrictedPeriod === state.plan.selectPeriod;
        if (!restricted) delete input.dataset.restrictedPeriod;
        estimate(main, store.getState());
        const busy = state.coupon.checkLoading;
        const valid = verified(input, state);
        input.readOnly = !!busy;
        verify.disabled = !!busy || !input.value.trim() || valid || restricted;
        submit.disabled = !!state.order.fetchLoading || !!state.order.saveLoading || !!state.order.cancelLoading || !valid;
        input.setAttribute('aria-invalid', String(restricted));
        hint.hidden = !input.value.trim();
        replace(hint, restricted ? text['此优惠券不适用于当前周期'] :
            valid ? text['优惠券已应用'] : text['请先验证优惠码']);
    }

    function verified(input, state) {
        const { coupon, checkLoading } = state.coupon;
        if (checkLoading) return false;
        if (!input.value.trim()) return !coupon.name;
        return !!coupon.name && (!coupon.limit_period?.length || coupon.limit_period.includes(state.plan.selectPeriod));
    }

    function guardConfirmation(dialog, trade, back, confirm) {
        const path = location.hash;
        let checking = false;
        let approved = false;
        let dismissed = false;
        back.addEventListener('click', () => { dismissed = true; }, true);
        dialog.addEventListener('keydown', event => {
            if (event.key === 'Escape') dismissed = true;
        }, true);
        confirm.addEventListener('click', async event => {
            // Only the single forwarded click below may reach Ant's original handler.
            if (approved) {
                approved = false;
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            if (checking || dismissed) return;
            checking = true;
            confirm.disabled = true;
            const before = store.getState().order.orders;
            let current = false;
            try {
                await store.dispatch({ type: 'order/fetch' });
                const { orders } = store.getState().order;
                const pending = orders.filter(row => row.status === 0 || row.status === 1);
                current = orders !== before && pending.length === 1 &&
                    pending[0].trade_no === trade && pending[0].status === 0;
            } catch { /* Leave the previous order intact if the read failed. */ }
            if (dismissed || location.hash !== path || !dialog.isConnected) return;
            if (!current) return back.click();
            approved = true;
            confirm.disabled = false;
            confirm.click();
            confirm.disabled = true;
        }, true);
    }

    function pendingDialog() {
        const dialog = document.querySelector('.ant-modal-confirm');
        const content = dialog?.querySelector('.ant-modal-confirm-content');
        if (!content || content.textContent !== text['你还有未完成的订单，购买前需要先进行取消，确定取消先前的订单吗？']) return;
        const previous = store.getState().order.orders[0];
        const confirm = dialog.querySelector('.ant-modal-confirm-btns .ant-btn-primary');
        const back = dialog.querySelector('.ant-modal-confirm-btns .ant-btn:not(.ant-btn-primary)');
        if (!back || !confirm) return;
        if (!previous || previous.status !== 0) {
            replace(dialog.querySelector('.ant-modal-confirm-title'), text['开通中']);
            replace(content, text['订单系统正在进行处理，请稍等1-3分钟。']);
            confirm.hidden = true;
            back.focus();
            return;
        }
        replace(dialog.querySelector('.ant-modal-confirm-title'), text['还有没支付的订单']);
        replace(dialog.querySelector('.ant-btn-primary span'), text['取消上一订单并继续']);
        const trade = document.createElement('bdi');
        trade.dir = 'ltr';
        trade.textContent = previous.trade_no;
        const number = document.createElement('div');
        number.className = 'previous-order-number';
        number.append(text['订单号'], trade);
        content.append(number);
        dialog.classList.add('previous-order');
        const wrapper = dialog.closest('.ant-modal-wrap');
        if (wrapper) {
            wrapper.setAttribute('aria-label', text['还有没支付的订单']);
            content.id = 'previous-order-warning';
            wrapper.setAttribute('aria-describedby', content.id);
        }
        // Ant queues a zero-delay timer to focus OK when it mounts. Block
        // that focus until the timer runs, then allow ordinary keyboard use.
        confirm.inert = true;
        setTimeout(() => { confirm.inert = false; }, 0);
        guardConfirmation(dialog, previous.trade_no, back, confirm);
        back.focus();
    }

    function uncertainResult(main, state, path) {
        const { order, checkoutLoading, cancelLoading, saveLoading } = state.order;
        const effects = state.loading?.effects ?? {};
        const checkout = order?.trade_no && path === '#/order/' + order.trade_no;
        const button = main.querySelector('#cashier .text-light > button.btn-block');
        // The bundle can leave the spinner set after a network error, even
        // though its effect has finished. Never repeat a write to find out.
        let message;
        if (checkout) {
            if (order.status !== 0) {
                if (sessionStorage.getItem(pendingCheckout) === order.trade_no) sessionStorage.removeItem(pendingCheckout);
            } else if (button) {
                const payments = [effects['order/checkout'], effects['order/checkoutByStripe']];
                if (checkoutLoading && payments.includes(false) && !payments.includes(true)) {
                    sessionStorage.setItem(pendingCheckout, order.trade_no);
                }
                if (sessionStorage.getItem(pendingCheckout) === order.trade_no) {
                    button.disabled = true;
                    const cancel = main.querySelector('.block-options button.btn-danger');
                    if (cancel) cancel.disabled = true;
                    message = text['支付状态未知'];
                }
            }
        } else if (path.startsWith('#/plan/')) {
            if (cancelLoading && effects['order/cancel'] === false) message = text['取消状态未知'];
            else if (saveLoading && effects['order/save'] === false) message = text['订单状态未知'];
        }
        let alert = main.querySelector('.order-uncertain');
        if (!message || !button) {
            alert?.remove();
            return;
        }
        if (!alert) {
            alert = document.createElement('div');
            alert.className = 'order-uncertain alert alert-warning mt-3 mb-0';
            alert.setAttribute('role', 'alert');
            const link = document.createElement('a');
            link.href = '#/order';
            link.className = 'alert-link';
            link.textContent = text['我的订单'];
            alert.append(message, document.createElement('br'), link);
            button.after(alert);
        }
    }

    function schedule() {
        if (scheduled) return;
        if (!/^#\/(plan|order)(?:[/?]|$)/.test(location.hash)) {
            lastPath = undefined;
            return;
        }
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            const main = document.querySelector('#main-container');
            if (!main) return;
            if (!store) {
                store = window.g_app?._store;
                if (!store) return;
                store.subscribe(schedule);
            }
            const path = location.hash.split('?')[0].replace(/\/$/, '');
            const state = store.getState();
            const config = state.comm.config;
            if (path === '#/order' && lastPath !== path) store.dispatch({ type: 'comm/config' });
            // A navigation inside the old UI can reuse the balance cached before a save or refund.
            if (path.startsWith('#/plan/') && lastPath !== path && state.user.userInfo?.email && !state.user.getUserInfoLoading) {
                store.dispatch({ type: 'user/getUserInfo' });
            }
            lastPath = path;
            main.classList.toggle('customer-orders', path === '#/order');
            if (path.startsWith('#/plan/')) coupon(main, state);
            if (path.startsWith('#/order/') || path.startsWith('#/plan/')) uncertainResult(main, state, path);
            if (!config || !(config.currency || config.currency_symbol)) return;
            if (path === '#/order') list(main, state.order, config);
            else if (path.startsWith('#/order/')) detail(main, state.order.order, config, path);
            else if (path === '#/plan') {
                for (const price of main.querySelectorAll('.block-header.plan + .block-content .h1')) {
                    if (config.currency !== config.currency_symbol) appendUnit(price, config.currency);
                }
            }
        });
    }

    new MutationObserver(() => {
        // Install the confirmation guard before Ant's timer, even when the
        // next animation frame is delayed.
        if (store && location.hash.startsWith('#/plan/')) pendingDialog();
        schedule();
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', schedule);
    schedule();
})();
