// What the trial page shows above its rows and in its sidebar (oxjob #3263): the facts
// strip, the timeline and a one-line eligibility summary, all read from the record.
// Facts only: no registry-written prose (CC0 rule, #3255).

const list = (v) => (Array.isArray(v) ? v : []);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "active-comparator" -> "Active comparator". */
export const humanize = (s) => {
    const t = String(s || '').replace(/[-_]+/g, ' ').trim();
    return t ? t[0].toUpperCase() + t.slice(1) : '';
};

/** A date at the precision the registry gave: 2020, Mar 2020 or 19 Mar 2020. */
export function formatTrialDate(date, precision) {
    const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(date || '');
    if (!m) return null;
    const [, y, mo, d] = m;
    const month = MONTHS[Number(mo) - 1];
    if (precision === 'year' || !month) return y;
    if (precision === 'month' || !d) return `${month} ${y}`;
    return `${Number(d)} ${month} ${y}`;
}

// Phase and masking are numbers 0-4 (contract v2: no lists of words). Phase 0 is
// ClinicalTrials.gov's "Early Phase 1"; masking is the level the registry reports.
export const PHASE_NAMES = { 0: 'Phase 0', 1: 'Phase 1', 2: 'Phase 2', 3: 'Phase 3', 4: 'Phase 4' };
export const MASKING_NAMES = { 0: 'Open label', 1: 'Single-blind', 2: 'Double-blind', 3: 'Triple-blind', 4: 'Quadruple-blind' };

/** [3] -> "Phase 3"; a combined phase [2, 3] -> "Phase 2/3"; none -> null. */
export function phasesLabel(phases) {
    const ns = [...new Set(list(phases).filter((n) => Number.isInteger(n) && n >= 0 && n <= 4))].sort((a, b) => a - b);
    return ns.length ? `Phase ${ns.join('/')}` : null;
}

/** "Double-blind"; "Blinded" when the registry says blinded without a level; null when unstated. */
export function maskingLabel(t) {
    if (MASKING_NAMES[t?.masking]) return MASKING_NAMES[t.masking];
    if (t?.is_masked === true) return 'Blinded';
    if (t?.is_masked === false) return MASKING_NAMES[0];
    return null;
}

/** The sponsor the registry marks as lead, or null (none marked: v2.1's is_lead null). */
export const leadSponsor = (t) => list(t?.sponsors).find((s) => s?.is_lead === true) || null;

/** A sponsor's name as the Sponsors row shows it: the matched institution's, else the printed one. */
export const sponsorName = (s) => (s?.institution?.id ? s.institution.display_name
    : (s?.raw_institution_name || s?.institution?.display_name)) || null;

// Status tone for the chip: open, finished, stopped or not known.
const STATUS_TONE = {
    'not-yet-recruiting': 'active', recruiting: 'active', 'enrolling-by-invitation': 'active',
    'active-not-recruiting': 'active', completed: 'done',
    terminated: 'stopped', withdrawn: 'stopped', suspended: 'stopped',
};
const slug = (id) => String(id || '').split('/').pop();

export function trialStatus(t) {
    const s = t?.status || t?.last_known_status;
    if (!s) return { value: 'Unknown', tone: 'unknown', note: null };
    return {
        value: s.display_name,
        tone: t.status ? (STATUS_TONE[slug(s.id)] || 'unknown') : 'unknown',
        // The registry stopped vouching for it (status null): show what it last said.
        note: t.status ? null : 'last known',
    };
}

/** A search result's line: registry number · status · phase · lead sponsor · years · enrollment. */
export function trialSubheaderParts(t) {
    const status = trialStatus(t);
    const years = t.start_year && t.completion_year && t.completion_year !== t.start_year
        ? `${t.start_year}-${t.completion_year}` : (t.start_year ? String(t.start_year) : null);
    return [
        t.registration_number,
        status.note ? `${status.value} (${status.note})` : t.status?.display_name,
        phasesLabel(t.phases),
        sponsorName(leadSponsor(t)),
        years,
        typeof t.enrollment === 'number' ? `${t.enrollment.toLocaleString('en-US')} participants` : null,
    ];
}

/** The facts strip at the top of the Details tab. */
export function trialFacts(t) {
    if (!t) return [];
    const facts = [];
    const regs = list(t.registrations).length ? list(t.registrations) : [t.primary_registration].filter(Boolean);
    if (regs.length) {
        facts.push({
            label: regs.length > 1 ? 'Registrations' : 'Registration',
            links: regs.map((r) => ({ text: r.registration_number, href: r.landing_page_url || null, note: r.source?.display_name || null })),
        });
    }
    const status = trialStatus(t);
    facts.push({ label: 'Status', chip: true, ...status });
    const phase = phasesLabel(t.phases);
    if (phase) facts.push({ label: 'Phase', value: phase });
    const designs = list(t.study_designs).map((d) => d.display_name).filter(Boolean);
    if (designs.length) facts.push({ label: 'Design', value: designs.join(', ') });
    const masking = maskingLabel(t);
    if (masking) facts.push({ label: 'Masking', value: masking });
    if (t.enrollment !== null && t.enrollment !== undefined) {
        facts.push({ label: 'Enrollment', value: Number(t.enrollment).toLocaleString('en-US'), note: t.enrollment_is_estimated ? 'estimated' : null });
    }
    const start = formatTrialDate(t.start_date, t.start_date_precision);
    if (start) facts.push({ label: 'Start', value: start, note: t.start_date_is_estimated ? 'estimated' : null });
    const end = formatTrialDate(t.completion_date, t.completion_date_precision);
    if (end) facts.push({ label: 'Completion', value: end, note: t.completion_date_is_estimated ? 'estimated' : null });
    return facts;
}

/** The sidebar timeline, oldest first; dates still to come drawn hollow. */
export function trialTimeline(t, today = new Date().toISOString().slice(0, 10)) {
    if (!t) return [];
    const pr = t.primary_registration || {};
    const rows = [
        { label: 'Registered', date: t.registration_date, precision: 'day' },
        { label: 'Started', date: t.start_date, precision: t.start_date_precision, estimated: t.start_date_is_estimated },
        {
            label: 'Primary completion', date: t.primary_completion_date,
            precision: t.primary_completion_date_precision, estimated: t.primary_completion_date_is_estimated,
        },
        { label: 'Completion', date: t.completion_date, precision: t.completion_date_precision, estimated: t.completion_date_is_estimated },
        { label: 'Results posted', date: t.results_posted_date, precision: 'day' },
        { label: 'Registry updated', date: pr.last_updated_date, precision: 'day' },
    ];
    return rows
        .filter((r) => formatTrialDate(r.date, r.precision))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((r) => ({
            label: r.date > today && r.label === 'Started' ? 'Starts' : r.label,
            date: formatTrialDate(r.date, r.precision),
            estimated: !!r.estimated,
            future: r.date > today,
        }));
}

/** "All sexes · Ages 18 to 75 · No healthy volunteers", from the booleans and ages. */
export function eligibilitySummary(e) {
    if (!e) return '';
    const parts = [];
    if (e.accepts_female && e.accepts_male) parts.push('All sexes');
    else if (e.accepts_female) parts.push('Women only');
    else if (e.accepts_male) parts.push('Men only');
    const lo = e.minimum_age_years;
    const hi = e.maximum_age_years;
    if (lo != null && hi != null) parts.push(`Ages ${lo} to ${hi}`);
    else if (lo != null && lo > 0) parts.push(`Ages ${lo} and over`);
    else if (hi != null) parts.push(`Ages up to ${hi}`);
    else {
        const groups = [
            e.accepts_children && 'children', e.accepts_adults && 'adults', e.accepts_older_adults && 'older adults',
        ].filter(Boolean);
        if (groups.length && groups.length < 3) parts.push(humanize(groups.join(', ')));
        else if (groups.length === 3) parts.push('All ages');
    }
    if (e.accepts_healthy_volunteers === true) parts.push('Healthy volunteers accepted');
    else if (e.accepts_healthy_volunteers === false) parts.push('No healthy volunteers');
    return parts.join(' · ');
}

/** The Works tab's line for works the trial counts but the page can't list; null when none. */
export function unlistedWorksNote(linked, listed) {
    const n = (linked || 0) - (listed || 0);
    if (n <= 0) return null;
    const count = n.toLocaleString('en-US');
    const which = listed ? `${count} more linked ${n === 1 ? 'work' : 'works'}` : `${count} linked ${n === 1 ? 'work' : 'works'}`;
    return `${which} can't be listed here yet.`;
}
