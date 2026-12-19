// Unix seconds cross the API boundary. Only calendar fields cross the input boundary.
(function () {
    'use strict';
    if (window.panelTime) return;
    const formatters = new Map();
    function current() {
        return window.panelPreferences?.display?.() ?? null;
    }
    function zone() {
        return current()?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    function operational() {
        return window.settings?.preferences?.operationalTimeZone;
    }
    function parts(seconds, timeZone) {
        if (!formatters.has(timeZone)) {
            formatters.set(timeZone, new Intl.DateTimeFormat('en-US', {
                timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
            }));
        }
        const result = {};
        for (const { type, value } of formatters.get(timeZone).formatToParts(seconds * 1000)) {
            if (type !== 'literal') result[type] = value;
        }
        return result;
    }

    function wall(seconds, timeZone = zone()) {
        if (!Number.isFinite(seconds) || Math.abs(seconds) > 8640000000000) return '';
        const p = parts(seconds, timeZone);
        return p.year.padStart(4, '0') + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second;
    }
    function offset(seconds, timeZone) {
        return Date.parse(wall(seconds, timeZone) + 'Z') / 1000 - seconds;
    }
    const pad = n => String(n).padStart(2, '0');
    function offsetName(value) {
        const n = Math.abs(value);
        return 'UTC' + (value < 0 ? '-' : '+') + pad(Math.floor(n / 3600)) + ':' + pad(Math.floor(n / 60) % 60)
            + (n % 60 ? ':' + pad(n % 60) : '');
    }

    // Treat a wall clock as a calendar tuple, never as a date in the host zone.
    // Probe offsets on either side of a transition and verify each proposed instant.
    // This also handles non-hour transitions, skipped days and invalid dates.
    function candidates(input, timeZone = zone()) {
        if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(input)) return [];
        const target = input.length === 16 ? input + ':00' : input;
        const nominal = Date.parse(target + 'Z') / 1000;
        if (!Number.isFinite(nominal)) return [];
        const offsets = new Set([-2, -1, 0, 1, 2].map(day => offset(nominal + day * 86400, timeZone)));
        return [...offsets].map(delta => ({ seconds: nominal - delta, label: offsetName(delta) }))
            .filter(item => wall(item.seconds, timeZone) === target)
            .sort((a, b) => a.seconds - b.seconds);
    }

    function format(seconds, kind = 'full', display = current()) {
        if (!display || !Number.isFinite(seconds) || Math.abs(seconds) > 8640000000000) return '';
        // Traffic rows represent operational days. They must never move into a neighbouring day.
        const timeZone = kind === 'report' ? operational() || display.timeZone : display.timeZone;
        const p = parts(seconds, timeZone);
        const fields = { Y: p.year, M: p.month, D: p.day };
        const date = [...display.dateFormat].map(field => fields[field]).join('-');
        if (kind === 'report' || kind === 'date') return date + ' ' + timeZone;
        const twelve = display.hourCycle === 'h12';
        const clock = (twelve ? pad(Number(p.hour) % 12 || 12) : p.hour) + ':' + p.minute +
            (kind === 'minute' ? '' : ':' + p.second) + (twelve ? Number(p.hour) < 12 ? ' AM' : ' PM' : '');
        // Display the offset for repeated hours so distinct instants stay distinguishable.
        const instant = Math.floor(seconds);
        const delta = offset(instant, timeZone);
        const repeated = [instant - 86400, instant + 86400].some(other => {
            const diff = delta - offset(other, timeZone);
            return diff && wall(instant + diff, timeZone) === wall(instant, timeZone);
        });
        return date + ' ' + clock + ' ' + timeZone + (repeated ? ' (' + offsetName(delta) + ')' : '');
    }

    // Find the calendar day's actual edges. A local day can be shorter or longer
    // than 24 hours, and in some zones midnight itself can be skipped.
    function dayBounds(seconds, timeZone = zone()) {
        const instant = Math.floor(seconds);
        const date = wall(instant, timeZone).slice(0, 10);
        function boundary(low, high, next) {
            while (low + 1 < high) {
                const mid = Math.floor((low + high) / 2);
                const day = wall(mid, timeZone).slice(0, 10);
                if (day > date || (!next && day === date)) high = mid;
                else low = mid;
            }
            return high;
        }
        return [boundary(instant - 172800, instant, false), boundary(instant, instant + 172800, true)];
    }

    window.panelTime = { current, zone, operational, wall, candidates, format, dayBounds };
})();
