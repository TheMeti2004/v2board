// The bundled Ant tables mount after navigation and omit a keyboard scroll target.
(function () {
    'use strict';
    const root = document.getElementById('root');
    const seen = new WeakSet();
    const resize = new ResizeObserver(entries => {
        for (const { target } of entries) {
            const body = target.closest('.ant-table-body');
            if (body) body.tabIndex = body.scrollWidth > body.clientWidth + 1 ? 0 : -1;
        }
    });

    function connect() {
        for (const grid of root.querySelectorAll('#main-container .ant-table-body > table')) {
            if (seen.has(grid)) continue;
            const body = grid.parentElement;
            // Ant replaces the inner table's class list whenever its scroll position changes.
            const table = body.closest('.ant-table-wrapper');
            if (!table || body.closest('.ant-table-fixed-right')) continue;
            const path = location.hash.split('?')[0].replace(/\/$/, '');
            if (path === '#/user') table.classList.add('v2-user-list');
            if (path === '#/ticket') table.classList.add('v2-ticket-list');
            if (path === '#/server/group') table.classList.add('v2-group-list');
            seen.add(grid);
            resize.observe(grid);
            resize.observe(body);
        }
    }

    new MutationObserver(connect).observe(root, { subtree: true, childList: true });
    connect();
})();
