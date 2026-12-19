// Run with node --test tests/admin-i18n.test.js. No frontend packages required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const asset = name => fs.readFileSync(path.join(__dirname, '../public/assets/admin', name), 'utf8');
const bundle = asset('umi.js');
const dictionaries = {};
for (const language of ['en-US', 'fa-IR', 'ru-RU']) {
    const register = (code, entries) => {
        assert.equal(code, language);
        dictionaries[code] = entries;
    };
    vm.runInNewContext(asset('i18n/' + language + '.js'), { window: { adminI18n: { register } } });
}

function start(storage = new Map(), reload = () => {}) {
    const window = {
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        location: { reload }
    };
    const document = { documentElement: {} };
    vm.runInNewContext(asset('i18n.js'), { window, document });
    for (const [code, entries] of Object.entries(dictionaries)) {
        window.adminI18n.register(code, entries);
    }
    return { ui: window.adminI18n, html: document.documentElement };
}

test('the bundled admin UI parses and all static translation calls have all translations', () => {
    new vm.Script(bundle);
    const english = dictionaries['en-US'];
    assert.deepEqual(Object.keys(english).sort(), Object.keys(dictionaries['fa-IR']).sort());
    assert.deepEqual(Object.keys(english).sort(), Object.keys(dictionaries['ru-RU']).sort());
    const matches = [...bundle.matchAll(/window\.adminI18n\.t\(("(?:\\.|[^"\\])*")\)/g)];
    assert.ok(matches.length > 0, 'Admin translation bindings are missing');
    for (const match of matches) {
        const key = JSON.parse(match[1]);
        for (const dictionary of Object.values(dictionaries)) {
            assert.equal(typeof dictionary[key], 'string', key);
        }
    }
});

test('English is the default even when the customer panel uses another language', () => {
    for (const saved of [undefined, 'unknown', '__proto__']) {
        const storage = new Map([['umi_locale', 'zh-CN'], ['v2board.admin.locale', saved]]);
        const { ui, html } = start(storage);
        assert.equal(html.lang, 'en-US');
        assert.equal(html.dir, 'ltr');
        assert.equal(ui.t('订阅管理'), 'Plans');
        assert.equal(ui.t('unrecognized'), 'unrecognized');
    }
});

test('changing the picker persists only the admin language and sets RTL on reload', () => {
    const storage = new Map([['umi_locale', 'ja-JP']]);
    let reloads = 0;
    const { ui } = start(storage, () => reloads++);
    const picker = ui.picker((type, props, ...children) => ({ type, props, children }));
    const select = picker.children.find(child => child.type === 'select');
    select.props.onChange({ target: { value: 'fa-IR' } });
    assert.equal(reloads, 1);
    assert.equal(storage.get('umi_locale'), 'ja-JP');
    const { ui: fa, html } = start(storage);
    assert.equal(html.lang, 'fa-IR');
    assert.equal(html.dir, 'rtl');
    assert.equal(fa.t('订阅管理'), 'مدیریت پلن‌ها');
    assert.equal(fa.t('套餐名称不能为空'), 'نام پلن را وارد کنید.');
    assert.equal(fa.t('模糊'), 'شامل');
    assert.equal(fa.componentLocale({ Empty: { description: '暂无数据' } }).Empty.description, 'داده‌ای وجود ندارد');
});

test('Chinese keeps original labels and API filter values do not get translated', () => {
    const { ui, html } = start(new Map([['v2board.admin.locale', 'zh-CN']]));
    assert.equal(html.dir, 'ltr');
    assert.equal(ui.t('订阅管理'), '订阅管理');
    const conditions = bundle.match(/condition:\s*\[[^\]]+\]/g);
    const contains = conditions.filter(value => /模糊|\\u6a21\\u7cca/.test(value));
    assert.ok(contains.length > 0);
    for (const condition of contains) assert.doesNotMatch(condition, /adminI18n/);
});

// Exercise the order detail links separately from the ordinary filter dropdown.
const orderLinks = [...bundle.matchAll(/onClick:\s*(\(\)\s*=>\s*this\.jumpUserFilter\("([^"]+)"[^\r\n]*\)),/g)];
const orderState = {
    user: { email: 'buyer@example.test' },
    invite_user: { email: 'referrer@example.test' }
};
for (const [field, person] of [['email', 'user'], ['invite_by_email', 'invite_user']]) {
    test('order detail preserves the API filter for ' + field + ' in every admin language', () => {
        const links = orderLinks.filter(([, , key]) => key === field);
        assert.equal(links.length, 1, 'Expected one order shortcut for ' + field);
        const handler = links[0][1];
        for (const locale of ['en-US', 'fa-IR', 'zh-CN']) {
            const { ui } = start(new Map([['v2board.admin.locale', locale]]));
            const args = vm.runInNewContext('(' + handler + ')()', {
                window: { adminI18n: ui },
                state: orderState,
                jumpUserFilter: (...values) => values
            });
            assert.deepEqual(args, [field, '模糊', orderState[person].email], locale);
        }
    });
}
