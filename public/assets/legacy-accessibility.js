// Accessibility fixes for the original bundles. Keep their routing, menu
// actions and dismissal handlers in charge of all state changes.
(function () {
    'use strict';
    const admin = window.adminI18n;
    const t = admin ? admin.t : key => window.settings.i18n[document.documentElement.lang][key];
    const narrow = matchMedia('(max-width: 991.98px)');
    const find = selector => document.querySelector(selector);
    const quick = '.v2board-shortcuts-item:has(.si-feed)';
    let sidebarOpen = false;
    let activePopup;
    let languages;

    function button(node, label) {
        if (!node || node.matches('a, button, [role=button]')) return;
        node.setAttribute('role', 'button');
        node.tabIndex = 0;
        if (label) node.setAttribute('aria-label', label);
        node.addEventListener('keydown', event => {
            if (event.target !== node || !['Enter', ' '].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'Enter' && !event.repeat) node.click();
        });
        node.addEventListener('keyup', event => {
            if (event.target === node && event.key === ' ') node.click();
        });
    }

    function languageMenu(header) {
        const trigger = header.querySelector('button:has(.fa-language)');
        if (!trigger) return;
        const expanded = trigger.classList.contains('ant-dropdown-open');
        trigger.setAttribute('aria-haspopup', 'menu');
        trigger.setAttribute('aria-expanded', String(expanded));
        if (!expanded) {
            languages = undefined;
            return;
        }
        const menu = find('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu');
        if (!menu || languages === menu) return;
        languages = menu;
        menu.tabIndex = -1;
        for (const item of menu.querySelectorAll('[role=menuitem]')) item.tabIndex = -1;
        menu.setAttribute('aria-label', t('界面语言'));
        if (document.activeElement === trigger) menu.querySelector('[role=menuitem]')?.focus();
    }

    function languageKey(event) {
        const trigger = find('#page-header button:has(.fa-language)');
        if (!trigger || (trigger !== event.target && !languages?.contains(event.target))) return;
        const key = event.key;
        if (!languages) {
            if (key === 'ArrowDown') {
                event.preventDefault();
                trigger.click();
            }
            return;
        }
        const items = [...languages.querySelectorAll('[role=menuitem]')];
        const current = items.indexOf(event.target);
        if (key === 'Escape' || key === 'Tab') {
            trigger.focus();
            trigger.click();
        } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
            const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1 :
                (current + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
            items[next]?.focus();
        } else if (current >= 0 && (key === 'Enter' || key === ' ')) {
            if (!event.repeat) items[current].click();
        } else return;
        event.stopPropagation();
        if (key !== 'Tab') event.preventDefault();
    }

    function navigation(container) {
        const header = find('#page-header');
        const sidebar = find('#sidebar');
        const main = find('#main-container');
        if (!header || !sidebar || !main) return;
        const toggle = header.querySelector('button:has(.fa-bars)');
        const close = sidebar.querySelector('a:has(.fa-times-circle)');
        const opened = narrow.matches && container.classList.contains('sidebar-o-xs');
        const actions = [
            [toggle, '导航菜单'],
            [close, '关闭'],
            [header.querySelector('button:has(.fa-language)'), '界面语言'],
        ];
        for (const [node, key] of actions) node?.setAttribute('aria-label', t(key));
        const heading = header.querySelector('.v2board-container-title');
        if (heading) {
            heading.setAttribute('role', 'heading');
            heading.setAttribute('aria-level', '1');
        }
        header.querySelector('button:has(.fa-search)')?.setAttribute('aria-label', t('搜索'));
        if (!admin) languageMenu(header);
        toggle?.setAttribute('aria-expanded', String(opened));
        toggle?.setAttribute('aria-controls', 'sidebar');
        sidebar.setAttribute('aria-label', t('导航菜单'));
        sidebar.inert = narrow.matches && !opened;
        header.inert = main.inert = opened;
        let skip = container.querySelector('.skip-main');
        if (!skip) {
            skip = document.createElement('button');
            skip.type = 'button';
            skip.className = 'skip-main';
            skip.textContent = t('跳到主要内容');
            skip.onclick = () => {
                const target = find('#main-container');
                target.tabIndex = -1;
                target.focus();
            };
            container.prepend(skip);
        }
        skip.disabled = opened;
        if (opened !== sidebarOpen) {
            sidebarOpen = opened;
            (opened ? close : toggle)?.focus();
        }
        const theme = header.querySelector('button:has(.fa-sun, .fa-moon)');
        theme?.setAttribute('aria-label', t('深色模式'));
        theme?.setAttribute('aria-pressed', String(!!theme.querySelector('.fa-moon')));
        const account = header.querySelector('button:has(.fa-user-circle)');
        if (account) {
            // WebKit can skip anchors when tabbing through a disclosure.
            for (const item of account.parentElement.querySelectorAll('a.dropdown-item:not([aria-disabled=true])')) {
                item.tabIndex = 0;
            }
            account.removeAttribute('aria-haspopup');
            account.setAttribute('aria-label', account.textContent.trim() || t('账户菜单'));
            account.setAttribute('aria-expanded', String(!!account.parentElement.querySelector('.dropdown-menu.show')));
        }
    }

    function thread() {
        const log = find('.js-chat-messages');
        const header = log?.previousElementSibling;
        const subject = header?.querySelector(':scope > span:first-child');
        if (!subject || !subject.textContent) return;
        const title = subject.textContent;
        let link = header.querySelector('.thread-back');
        if (!link) {
            header.classList.add('thread-controls');
            link = document.createElement('a');
            link.href = '#/ticket';
            link.tabIndex = 0;
            link.className = 'thread-back';
            link.title = t('返回工单列表');
            const arrow = document.createElement('i');
            arrow.className = 'fa fa-arrow-left ticket-arrow';
            arrow.setAttribute('aria-hidden', 'true');
            const name = document.createElement('bdi');
            name.className = 'text-truncate';
            link.append(arrow, name);
            subject.hidden = true;
            subject.after(link);
            button(header.querySelector('.anticon-user'), t('用户管理'));
            button(header.querySelector('.anticon-solution'), t('TA的流量记录'));
            log.setAttribute('role', 'log');
            log.tabIndex = 0;
        }
        if (link.lastChild.textContent !== title) {
            link.lastChild.textContent = title;
            link.setAttribute('aria-label', link.title + ' · ' + title);
            log.setAttribute('aria-label', title);
        }
        const reply = find('.js-chat-input');
        if (reply?.placeholder) reply.setAttribute('aria-label', reply.placeholder);
    }

    // Ant can render a second, fixed actions column. Get the identifier
    // and subject from the matching row in the main table in either case.
    function ticketFor(link) {
        const index = link.closest('tr')?.sectionRowIndex;
        const table = link.closest('.v2-ticket-list');
        const row = table?.querySelector('.ant-table-body tbody')?.rows[index];
        const id = row?.cells[0]?.textContent.trim();
        if (!id || !/^\d+$/.test(id)) return;
        return { id, subject: row.cells[1].textContent };
    }

    function confirmClose(link) {
        const ticket = ticketFor(link);
        if (!ticket || find('.ticket-question')) return;
        const dialog = document.createElement('dialog');
        dialog.className = 'ticket-question ant-modal';
        dialog.setAttribute('aria-labelledby', 'close-ticket-title');
        dialog.setAttribute('aria-describedby', 'close-ticket-subject');
        dialog.innerHTML = '<div class="ant-modal-content">' +
            '<div class="ant-modal-header"><div class="ant-modal-title" id="close-ticket-title"></div></div>' +
            '<div class="ant-modal-body" id="close-ticket-subject"></div>' +
            '<div class="ant-modal-footer"><button type="button" class="ant-btn"></button>' +
            '<button type="button" class="ant-btn ant-btn-danger"></button></div></div>';
        dialog.querySelector('#close-ticket-title').textContent = t('确定关闭此工单吗？');
        dialog.querySelector('#close-ticket-subject').textContent = '#' + ticket.id + ' · ' + ticket.subject;
        const [cancel, accept] = dialog.querySelectorAll('button');
        cancel.textContent = t('取消');
        accept.textContent = t('关闭');
        cancel.onclick = () => finish(false);
        accept.onclick = () => finish(true);
        dialog.oncancel = event => {
            event.preventDefault();
            finish(false);
        };
        dialog.onkeydown = event => {
            if (event.key !== 'Tab') return;
            event.preventDefault();
            (event.target === cancel ? accept : cancel).focus();
        };
        function finish(confirmed) {
            if (!dialog.open) return;
            dialog.close();
            dialog.remove();
            if (!link.isConnected || link.hasAttribute('disabled') || ticketFor(link)?.id !== ticket.id) return;
            link.focus();
            if (confirmed && /^#\/ticket\/?(?:\?|$)/.test(location.hash)) {
                // Forward one click through the bundle, with no second API client.
                approvedClose = link;
                try { link.click(); } finally { approvedClose = undefined; }
            }
        }
        document.body.append(dialog);
        dialog.showModal();
    }

    let approvedClose;
    document.addEventListener('click', event => {
        const link = event.target.closest('.v2-ticket-list td:last-child a:last-of-type');
        if (!link || link.textContent.trim() !== t('关闭')) return;
        event.preventDefault();
        if (link === approvedClose) return;
        event.stopImmediatePropagation();
        if (!link.hasAttribute('disabled')) confirmClose(link);
    }, true);

    function ticketActions() {
        for (const link of document.querySelectorAll('.v2-ticket-list td:last-child a:last-of-type')) {
            if (link.textContent.trim() !== t('关闭')) continue;
            const disabled = link.hasAttribute('disabled');
            link.setAttribute('aria-disabled', String(disabled));
            link.tabIndex = disabled ? -1 : 0;
            link.setAttribute('role', 'button');
            link.setAttribute('aria-haspopup', 'dialog');
            // Activate on release so Space cannot also press the focused
            // Cancel button as the dialog opens.
            link.onkeydown = event => { if (event.key === ' ') event.preventDefault(); };
            link.onkeyup = event => { if (event.key === ' ') link.click(); };
        }
    }

    function subscription() {
        const trigger = find(quick);
        if (!trigger) {
            activePopup = undefined;
            return;
        }
        for (const item of document.querySelectorAll('.v2board-shortcuts-item')) button(item);
        trigger.setAttribute('aria-haspopup', 'dialog');
        const qr = find('.ant-modal-wrap:has(.ant-modal-body canvas)');
        const list = find('.subscribe-for-qrcode')?.parentElement;
        const menu = list?.closest('.ant-modal-wrap, .ant-drawer-open');
        const popup = qr?.getClientRects().length ? qr : menu?.getClientRects().length ? menu : null;
        if (menu && list) {
            list.classList.add('subscription-menu');
            for (const item of list.children) {
                if (!item.querySelector('button, a')) button(item);
                item.querySelector('img')?.setAttribute('alt', '');
            }
            menu.inert = popup === qr;
        }
        if (popup && !popup.querySelector('.subscription-close')) {
            const close = document.createElement('button');
            close.type = 'button';
            close.className = 'ant-modal-close subscription-close';
            close.setAttribute('aria-label', t('关闭'));
            close.textContent = '×';
            const drawer = popup.matches('.ant-drawer');
            // Ant ignores mask clicks during its opening animation. Use its
            // keyboard dismissal handler even if the close button was clicked.
            close.onclick = () => {
                if (drawer) popup.querySelector('.ant-drawer-mask')?.click();
                else popup.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape', keyCode: 27 }));
            };
            popup.setAttribute('role', 'dialog');
            popup.setAttribute('aria-modal', 'true');
            popup.setAttribute('aria-label', t(popup === qr ? '扫描二维码订阅' : '一键订阅'));
            popup.querySelector('.ant-modal-content, .ant-drawer-content')?.append(close);
        }
        if (popup === activePopup) return;
        const previous = activePopup;
        activePopup = popup;
        if (!popup) {
            if (previous) trigger.focus();
        } else if (popup === qr) popup.querySelector('.subscription-close')?.focus();
        else list.querySelector(previous ? '.subscribe-for-qrcode' : '[role=button]')?.focus();
    }

    document.addEventListener('keydown', event => {
        if (activePopup) {
            if (event.key === 'Escape' && activePopup.matches('.ant-drawer')) {
                event.preventDefault();
                event.stopPropagation();
                activePopup.querySelector('.subscription-close')?.click();
            } else if (event.key === 'Tab') {
                const controls = [...activePopup.querySelectorAll('button:enabled, a[href], [role=button]')]
                    .filter(node => node.getClientRects().length);
                if (event.target === (event.shiftKey ? controls[0] : controls.at(-1))) {
                    event.preventDefault();
                    controls[event.shiftKey ? controls.length - 1 : 0]?.focus();
                }
            }
        } else if (!admin && (languages || event.target.matches('button:has(.fa-language)'))) {
            languageKey(event);
        } else if (event.key === 'Escape' && sidebarOpen) {
            find('#sidebar a:has(.fa-times-circle)')?.click();
        } else if (event.key === 'Escape') {
            const account = find('#page-header button[aria-expanded=true]:has(.fa-user-circle)');
            if (account) {
                account.click();
                account.focus();
            }
        }
    }, true);

    // The original theme editor renders raw schema labels. Only adapt the
    // bundled theme, never an input value, theme name or custom description.
    function themeSettings() {
        for (const name of document.querySelectorAll('.block.bg-image.bg-primary h3')) {
            const description = name.nextElementSibling;
            if (name.textContent === 'default' && description?.textContent === '默认主题' && t('默认主题') !== '默认主题') {
                description.textContent = t('默认主题');
            }
        }
        const title = find('.ant-modal-title');
        if (!title) return;
        const modal = title.closest('.ant-modal');
        if (title.textContent === t('配置') + 'default' + t('主题')) {
            title.textContent = t('主题设置') + ' · default';
            modal.classList.add('legacy-theme-editor');
        }
        if (!modal.classList.contains('legacy-theme-editor')) return;
        for (const group of modal.querySelectorAll('.form-group')) {
            const label = group.querySelector('label');
            const control = group.querySelector('[role=combobox], input, textarea');
            if (!label || !control) continue;
            const name = t(label.textContent);
            if (label.textContent !== name) label.textContent = name;
            control.setAttribute('aria-label', name);
            if (control.placeholder) control.placeholder = t(control.placeholder);
        }
        for (const option of document.querySelectorAll('.legacy-theme-editor .ant-select-selection-selected-value, .ant-select-dropdown-menu-item')) {
            if (option.childElementCount) continue;
            const label = t(option.textContent);
            if (option.textContent !== label) option.textContent = label;
            if (option.title) option.title = t(option.title);
        }
    }

    // Index of the human-readable record name in the original Ant table.
    const nameColumns = new Map([
        ['#/plan', 3], ['#/server/manage', 2], ['#/notice', 2],
        ['#/knowledge', 3], ['#/config/payment', 2], ['#/coupon', 2],
    ]);

    function controlNames(main, path) {
        if (!admin) {
            const search = main.querySelector('.v2board-knowledge-search-bar');
            if (search) {
                search.setAttribute('role', 'search');
                for (const node of search.querySelectorAll('input, button.ant-input-search-button')) {
                    node.setAttribute('aria-label', t('搜索文档'));
                }
                search.querySelector('.anticon-search')?.setAttribute('aria-hidden', 'true');
            }
            return;
        }
        if (path === '#/server/manage' || path === '#/ticket') {
            const input = main.querySelector('input.ant-input[placeholder]');
            if (input?.placeholder) input.setAttribute('aria-label', input.placeholder);
        }
        if (path === '#/server/manage') {
            main.querySelector('button:has(.anticon-plus)')?.setAttribute('aria-label', t('新建节点'));
            // Mobile user agents receive an Ant list in place of the table.
            for (const item of main.querySelectorAll('.v2board_node_mobile')) {
                const name = item.querySelector('.ant-list-item-meta-title')?.textContent.trim();
                if (name) item.querySelector('button[role=switch]')?.setAttribute('aria-label', t('显隐') + ' · ' + name);
            }
        }
        if (path === '#/user') {
            main.querySelector('button:has(.anticon-user-add)')?.setAttribute('aria-label', t('创建用户'));
        }
        if (path === '#/config/system') {
            for (const field of main.querySelectorAll('.row > .col-lg-6.text-right')) {
                const title = field.previousElementSibling?.firstElementChild?.textContent.trim();
                const controls = field.querySelectorAll('input.form-control, textarea, [role=switch]');
                if (title && controls.length === 1 && !controls[0].matches('[aria-label],[aria-labelledby]')) {
                    controls[0].setAttribute('aria-label', title);
                }
            }
        }
        const nameColumn = nameColumns.get(path);
        if (nameColumn === undefined) return;
        for (const control of main.querySelectorAll('tbody td button[role=switch]')) {
            const cell = control.closest('td');
            const header = cell.closest('table').tHead?.rows[0]?.cells[cell.cellIndex];
            const name = cell.parentElement.cells[nameColumn]?.textContent.trim();
            const action = header?.textContent.trim();
            if (action && name) control.setAttribute('aria-label', action + ' · ' + name);
        }
    }

    function update() {
        const container = find('#page-container');
        if (container) navigation(container);
        const main = find('#main-container');
        if (main) controlNames(main, location.hash.split('?')[0].replace(/\/$/, ''));
        if (admin && /^#\/config\/theme\/?(?:\?|$)/.test(location.hash)) themeSettings();
        if (/^#\/ticket\/?(?:\?|$)/.test(location.hash)) ticketActions();
        if (/^#\/ticket\/\d+/.test(location.hash)) thread();
        if (!admin && (activePopup || /^#\/(dashboard)?(?:[/?]|$)/.test(location.hash))) subscription();
    }

    const observer = new MutationObserver(records => {
        if (records.some(record => record.type === 'childList' ||
            record.target.matches('#page-container, #page-header i, #page-header button, .dropdown-menu, .ant-dropdown, .ant-modal-wrap, .ant-drawer'))) update();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    narrow.addEventListener('change', update);
    window.addEventListener('hashchange', update);
    update();
})();
