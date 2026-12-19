// Per-page imports for the two pinned webpack 4 entries. Do not patch Date,
// Moment, Ant or React globally. Downloads and API timestamps keep their formats.
(function () {
    'use strict';
    const clock = window.panelTime;
    if (!clock?.current() && !window.panelAccount) return;
    const admin = window.settings.preferences.panel === 'admin';
    const editors = { CgOb: 'submit', Qg4q: 'submit', hVla: 'onOk', Q55k: 'generate', showgiftcardpage: 'generate' };
    const pages = admin
        ? ['FPmv', 'JZE9', 'RJTe', 'X0q5', 'd1ca', 'jJ5y', 'pi3A', 'sFYk', ...Object.keys(editors)]
        : ['FPmv', 'GPI8', 'TkWt', 'UJb+', 'V4Fw', 'py8M', 'tt7W', 'yA36'];

    function pageMoment(moment, page) {
        return function (...args) {
            const value = moment(...args);
            if (args.length !== 1 || !Number.isFinite(args[0])) return value;
            const original = value.format.bind(value);
            value.format = pattern => {
                if (!['YYYY/MM/DD', 'YYYY-MM-DD', 'YYYY/MM/DD HH:mm', 'YYYY-MM-DD HH:mm:ss'].includes(pattern)) {
                    return original(pattern);
                }
                const report = page === 'TkWt' || page === 'X0q5';
                const expiry = page === 'UJb+' && pattern === 'YYYY/MM/DD';
                const kind = report ? 'report' : expiry || pattern.endsWith('ss') ? 'full'
                    : pattern.endsWith('mm') ? 'minute' : 'date';
                const text = clock.format(args[0] / 1000, kind);
                return !expiry && document.documentElement.dir === 'rtl' ? '\u2066' + text + '\u2069' : text;
            };
            return value;
        };
    }

    function dashboard(React) {
        const h = React.createElement;
        return { ...React, createElement(type, props, ...children) {
            const element = h(type, props, ...children);
            if (props?.className !== 'row no-gutters') return element;
            return h(React.Fragment, null, h('p', { className: 'text-muted mb-2', 'data-testid': 'report-zone' },
                window.adminI18n.t('报表时区'), ' ', h('bdi', { dir: 'ltr' }, clock.operational())), element);
        } };
    }

    function formImports(React, page) {
        const h = React.createElement;
        const Field = window.createTimeField(React);
        const t = window.adminI18n.t;
        const action = editors[page];
        const Owner = React.createContext(null);
        let nextId = 0;
        const ids = new WeakMap();
        function rowKey(item) {
            if (!ids.has(item)) ids.set(item, ++nextId);
            return ids.get(item);
        }

        // Supply form-local validation to the existing submit handlers, including
        // keyboard submission. Unresolved times never reach Redux or an API payload.
        class Component extends React.Component {
            constructor(props) {
                super(props);
                const render = this.render;
                const submit = this[action];
                this.timeErrors = new Set();
                if (page === 'hVla') {
                    // The pinned filter drawer reuses the value of the previous field.
                    const change = this.onChange;
                    this.onChange = (key, value, index, option) => {
                        const row = this.state.filter[index];
                        if (key === 'key' && row.key !== value) row.value = '';
                        return change.call(this, key, value, index, option);
                    };
                }
                this.render = () => {
                    this.dateIndex = 0;
                    return h(Owner.Provider, { value: this }, render.call(this));
                };
                this[action] = (...args) => {
                    const first = this.timeErrors.values().next().value;
                    if (first) return (first.querySelector('select[aria-invalid=true]')
                        || first.querySelector('input[aria-invalid=true]') || first.querySelector('input'))?.focus();
                    return submit.apply(this, args);
                };
            }
        }

        function Fields({ initial, onChange, range, date }) {
            const owner = React.useContext(Owner);
            const ref = React.useRef(null);
            const [prefix] = React.useState(() => 'legacy-' + page + '-' + ++nextId);
            const [values, setValues] = React.useState(initial);
            const reversed = range && values.every(Boolean) && Number(values[1]) <= Number(values[0]);
            const invalid = reversed || values.some(value => value.startsWith('!') || (range && !value));
            React.useLayoutEffect(() => {
                const node = ref.current;
                if (invalid) owner.timeErrors.add(node);
                return () => owner.timeErrors.delete(node);
            }, [owner, invalid]);
            function change(index, value) {
                const next = values.slice();
                next[index] = value;
                setValues(next);
                if (next.some(entry => entry.startsWith('!'))) return;
                // The scoped Ant callbacks only use format('X') for Unix seconds.
                const dates = next.map(seconds => seconds ? { format: () => seconds } : null);
                onChange(range ? dates : dates[0]);
            }
            function today() {
                const [start, end] = clock.dayBounds(Date.now() / 1000);
                owner.setState(({ filter }) => ({
                    filter: filter.flatMap(item => item !== date ? [item] : [
                        { ...item, condition: '>=', value: String(start) },
                        { ...item, condition: '<', value: String(end) }
                    ])
                }));
            }
            return h('div', { ref, className: 'legacy-time-inputs' },
                values.map((value, i) => h(Field, {
                    key: i, id: prefix + '-' + i, value, className: 'ant-input', required: range,
                    'aria-label': range ? t(i ? '结束时间' : '开始时间') : t(page === 'hVla' ? '欲检索内容' : '到期时间'),
                    onValue: next => change(i, next)
                })),
                date && !values[0] && h('button', { type: 'button', className: 'ant-btn ant-btn-link', onClick: today }, t('今天')),
                reversed && h('div', { role: 'alert', className: 'text-danger' }, t('结束时间必须晚于开始时间。')));
        }

        function Picker({ range, onChange }) {
            const owner = React.useContext(Owner);
            if (!owner.state.visible) return null;
            const draft = owner.state.submit;
            let source, key, date;
            if (page === 'hVla') {
                date = owner.state.filter.filter(item =>
                    owner.props.keys.some(field => field.key === item.key && field.type === 'date'))[owner.dateIndex++];
                source = [date.value];
                key = rowKey(date);
            } else if (range) {
                source = [draft.started_at, draft.ended_at];
                key = draft.id;
            } else {
                const account = page === 'CgOb' ? owner.props.user.user : draft;
                source = [account.expired_at];
                key = account.id;
            }
            return h(Fields, { key, range, onChange, date, initial: source.map(item => String(item ?? '')) });
        }
        Picker.RangePicker = props => h(Picker, { ...props, range: true });
        return { react: { ...React, Component }, picker: { a: Picker } };
    }

    function install(module, exports, load) {
        if (!clock.current()) return;
        for (const page of pages) {
            const factory = load.m[page];
            if (!factory) continue;
            load.m[page] = function (module, exports, require) {
                const form = admin && editors[page] ? formImports(require('q1tI'), page) : null;
                function localImport(id) {
                    if (id === '+eQT' && form) return form.picker;
                    if (id === 'q1tI' && form) return form.react;
                    if (id === 'q1tI' && page === 'sFYk') return dashboard(require(id));
                    if (id === 'wd/R') return pageMoment(require(id), page);
                    return require(id);
                }
                Object.assign(localImport, require);
                factory.call(this, module, exports, localImport);
            };
        }
    }

    const queue = window.webpackJsonp = window.webpackJsonp || [];
    queue.push([[], { panelTimeEntry: install }, [['panelTimeEntry']]]);
})();
