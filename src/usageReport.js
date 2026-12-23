// The organization usage report (oxjob #3827): turning users-api's /organizations/<id>/usage-report into words. Pure.
// Which figures may be shown is users-api's decision (usage_report.py, the five-person rule); nothing here undoes it.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parts = (iso) => iso.slice(0, 10).split('-').map(Number);
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function dayLabel(iso) {
    const [year, month, day] = parts(iso);
    return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function monthLabel(iso) {
    const [year, month] = parts(iso);
    return `${MONTHS[month - 1]} ${year}`;
}

// "Nov 2026", "Oct to Dec 2026", "Nov 2026 to Jan 2027"; with days when a period starts or ends inside a month.
export function periodLabel({ from, to }) {
    const [y1, m1, d1] = parts(from);
    const [y2, m2, d2] = parts(to);
    if (d1 !== 1 || d2 !== lastDay(y2, m2)) return `${dayLabel(from)} to ${dayLabel(to)}`;
    if (y1 === y2 && m1 === m2) return monthLabel(from);
    return `${y1 === y2 ? MONTHS[m1 - 1] : monthLabel(from)} to ${monthLabel(to)}`;
}

export const count = (n) => Number(n || 0).toLocaleString('en-US');

export function usd(n) {
    const value = Number(n || 0);
    if (value > 0 && value < 0.01) return 'under $0.01';
    return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

// Newest first, as tables show them.
export const newestFirst = (rows) => [...(rows || [])].reverse();

const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] || 0), 0);

function measureYear(figures, months, fields) {
    const inYear = (figures || []).filter((f) => f.to >= months.from && f.from <= months.to);
    const shown = inYear.filter((f) => f.status === 'shown');
    return {
        shown: shown.length > 0,
        waiting: inYear.filter((f) => f.status === 'too_few').map(periodLabel),
        estimated: shown.some((f) => f.estimated),
        from: shown[0]?.from,
        to: shown[shown.length - 1]?.to,
        most_people: Math.max(0, ...shown.map((f) => f.people)),
        ...Object.fromEntries(fields.map((field) => [field, sum(shown, field)])),
    };
}

// The one-page summary: the last twelve finished months, or as many as there are. Adds up only figures the report shows.
export function yearSummary(report) {
    const months = (report?.plan_use?.months || []).filter((m) => !m.so_far).slice(-12);
    if (!months.length) return null;
    const period = { from: months[0].from, to: months[months.length - 1].to };
    return {
        ...period,
        months: months.length,
        requests: sum(months, 'requests'),
        usd: sum(months, 'usd'),
        affiliation_fixes: sum(months, 'affiliation_fixes'),
        website: measureYear(report.people_use.website, period, ['searches', 'work_views', 'unique_works']),
        personal_keys: measureYear(report.people_use.personal_keys, period, ['api_requests']),
    };
}
