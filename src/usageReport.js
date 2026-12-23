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

// One kind of use over the year. A figure can span months (users-api adds quiet months together) and can't be split, so
// one that began before the year is left out and named. status: 'shown', 'none' (nobody) or 'too_few'.
function measureYear(figures, year, fields) {
    const within = (figures || []).filter((f) => f.from >= year.from && f.to <= year.to);
    const known = within.filter((f) => f.status !== 'too_few');
    const shown = known.filter((f) => f.status === 'shown');
    return {
        status: shown.length ? 'shown' : known.length ? 'none' : 'too_few',
        too_few: within.filter((f) => f.status === 'too_few').map(periodLabel),
        began_earlier: (figures || []).filter((f) => f.from < year.from && f.to >= year.from && f.status !== 'none').map(periodLabel),
        estimated: shown.some((f) => f.estimated),
        most_people: Math.max(0, ...shown.map((f) => f.people)),
        months_each: shown.every((f) => f.from.slice(0, 7) === f.to.slice(0, 7)),
        ...Object.fromEntries(fields.map((field) => [field, sum(shown, field)])),
    };
}

// The one-page summary: the last twelve calendar months that are over, or as many as there are. Adds up only figures
// the report shows.
export function yearSummary(report) {
    const over = (report?.plan_use?.months || []).filter((m) => !m.so_far);
    if (!over.length) return null;
    const to = over[over.length - 1].to;
    const [y, m] = parts(to);
    const yearStart = new Date(Date.UTC(y, m - 12, 1)).toISOString().slice(0, 10);
    const months = over.filter((month) => month.from >= yearStart);
    const year = { from: months[0].from, to };
    return {
        ...year,
        months: months.length,
        requests: sum(months, 'requests'),
        usd: sum(months, 'usd'),
        affiliation_fixes: sum(months, 'affiliation_fixes'),
        searches: measureYear(report.people_use.searches, year, ['searches']),
        works: measureYear(report.people_use.works, year, ['work_views', 'unique_works']),
        personal_keys: measureYear(report.people_use.personal_keys, year, ['api_requests']),
    };
}
