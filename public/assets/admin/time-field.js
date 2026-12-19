// Both the React source entry and the legacy picker adapter pass their own React runtime.
(function () {
    'use strict';
    window.createTimeField = function (React) {
        const h = React.createElement;
        return function TimeField({ value, onValue, ...props }) {
            const { t } = window.adminI18n;
            const clock = window.panelTime;
            const [zone] = React.useState(clock.zone);
            // An unresolved local value is deliberately not a number and cannot be submitted.
            const unresolved = value.startsWith('!');
            const local = unresolved ? value.slice(1) : value ? clock.wall(Number(value), zone) : '';
            const choices = React.useMemo(() => clock.candidates(local, zone), [local, zone]);
            const missing = !!local && choices.length === 0;
            const message = missing ? t('此时间不存在，请选择其他时间。') : t('此时间出现两次，请选择时差。');
            const change = event => {
                const input = event.target;
                if (input.validity.badInput) return onValue('!');
                if (!input.value) return onValue('');
                const options = clock.candidates(input.value, zone);
                // A browser may omit :00. Editing a different field or re-entering the
                // same time must not silently choose the first of two occurrences.
                if (options.some(item => String(item.seconds) === value)) return;
                onValue(options.length === 1 ? String(options[0].seconds) : '!' + input.value);
            };
            const id = props.id;
            const problem = unresolved || missing;
            const display = clock.current();
            const label = display && value && !problem ? clock.format(Number(value), 'full', { ...display, timeZone: zone }) : zone;
            function invalid(event) {
                if (!problem) return;
                // Native validation still blocks submission. The inline message and
                // the offset selector must remain visible to keyboard users.
                event.preventDefault();
                const field = event.currentTarget.closest('.panel-time-field');
                (field.querySelector('select') || field.querySelector('input')).focus();
            }
            return h('div', { className: 'panel-time-field' },
                h('input', { ...props, type: 'datetime-local', step: 1, dir: 'ltr', value: local, onChange: change,
                    onInvalid: invalid,
                    'aria-invalid': problem || props['aria-invalid'],
                    'aria-describedby': [id + '-zone', problem ? id + '-issue' : props['aria-describedby']].filter(Boolean).join(' '),
                    ref: input => input?.setCustomValidity(problem ? (local ? message : t('请输入完整的日期和时间。')) : '')
                }),
                h('small', { id: id + '-zone', className: 'text-muted' }, h('bdi', { dir: 'ltr' }, label)),
                problem && h('div', { id: id + '-issue', role: 'alert', className: 'text-danger' },
                    local ? message : t('请输入完整的日期和时间。')),
                choices.length > 1 && h('select', {
                    className: 'ant-input', dir: 'ltr', value: unresolved ? '' : value,
                    'aria-label': (props['aria-label'] || t('到期时间')) + ' · ' + t('选择时差'),
                    'aria-invalid': problem, 'aria-describedby': problem ? id + '-issue' : id + '-zone',
                    onInvalid: invalid,
                    required: true, disabled: props.disabled,
                    onChange: event => onValue(event.target.value)
                }, h('option', { disabled: true, value: '' }, t('选择时差')),
                ...choices.map(item => h('option', { key: item.seconds, value: item.seconds }, item.label)))
            );
        };
    };
})();
