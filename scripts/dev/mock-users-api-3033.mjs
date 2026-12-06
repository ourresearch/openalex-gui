#!/usr/bin/env node
// A local stand-in for users-api's grant curation endpoints (oxjob #3033), for driving the GUI before the real
// endpoints ship. Dev only: nothing under scripts/ is part of the site build.
//
//   MOCK_AUTHOR_ID=A123 MOCK_FUNDER_IDS=F1,F2 MOCK_API_KEY=... node scripts/dev/mock-users-api-3033.mjs
//   npx nuxt dev --port 8083     # port 8083 points the GUI's users-api at http://localhost:5106 (apiConfig.js)
//
// Who you are comes from the Bearer token (put it in localStorage "token"):
//   researcher  a claim owner of MOCK_AUTHOR_ID, in the beta
//   funder      curator of an organization linked to MOCK_FUNDER_IDS
//   admin       staff
//   plain       a claim owner of MOCK_AUTHOR_ID, NOT in the beta (every new endpoint answers 403 {"error":"beta"})
// State lives in memory. MOCK_DATA_HEALTH=none makes GET /funders/F/data-health answer 404, to test the fallback.
// Shapes follow users-api as built (checked against it on 6 Dec 2026, oxjob #3033) and walden's export payloads.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = +(process.env.MOCK_PORT || 5106);
const AUTHOR = process.env.MOCK_AUTHOR_ID ? `https://openalex.org/${process.env.MOCK_AUTHOR_ID}` : null;
const FUNDERS = (process.env.MOCK_FUNDER_IDS || '').split(',').filter(Boolean).map((f) => `https://openalex.org/${f.trim()}`);
const API_KEY = process.env.MOCK_API_KEY || null;
const DATA_HEALTH = process.env.MOCK_DATA_HEALTH || 'export';
const API = 'https://api.openalex.org';
const ORG_ID = 'org-funder-1';

const PERSONAS = {
  researcher: { id: 'u-researcher', display_name: 'Test Researcher', email: 'researcher@example.org', author_id: AUTHOR, beta: true },
  plain: { id: 'u-plain', display_name: 'Test Plain', email: 'plain@example.org', author_id: AUTHOR, beta: false },
  funder: { id: 'u-funder', display_name: 'Test Funder Curator', email: 'curator@example.org', author_id: null, beta: false,
    organization_id: ORG_ID, organization_role: 'curator' },
  admin: { id: 'u-admin', display_name: 'Test Staff', email: 'staff@example.org', author_id: null, beta: false, is_admin: true },
};

const org = {
  id: ORG_ID, name: 'Example Research Funder', domains: ['example.org'], openalex_id: null, funder_ids: FUNDERS,
  funder_policy: null, plan: 'member', created: '2026-12-01T00:00:00', members: [],
};

const curations = [];
const uploads = [];
let clock = 0;
const now = () => new Date(Date.UTC(2026, 11, 6, 18, 0, clock++)).toISOString();

function featuresFor(p) {
  const inFunderOrg = p.organization_id === ORG_ID && org.funder_ids.length > 0;
  return { grant_curation: !!(p.is_admin || p.is_site_curator || p.beta || inFunderOrg) };
}

function me(p) {
  const inOrg = p.organization_id === ORG_ID;
  return {
    id: p.id, display_name: p.display_name, email: p.email, is_admin: !!p.is_admin, is_site_curator: false,
    author_id: p.author_id, claim: p.author_id ? { decision: 'approved', author_id: p.author_id } : null,
    api_key: API_KEY, plan: null, emails: [], feature_flags: [],
    organization_id: inOrg ? ORG_ID : null, organization_name: inOrg ? org.name : null,
    organization_role: inOrg ? p.organization_role : null, organization_plan: inOrg ? org.plan : null,
    organization: inOrg ? { id: ORG_ID, funder_ids: org.funder_ids } : null,
    features: featuresFor(p),
  };
}

// --- public API reads, cached ---
const cache = new Map();
async function apiGet(path) {
  if (cache.has(path)) return cache.get(path);
  const sep = path.includes('?') ? '&' : '?';
  const url = `${API}/${path}${API_KEY ? `${sep}api_key=${API_KEY}` : ''}`;
  try {
    const resp = await fetch(url);
    const data = resp.ok ? await resp.json() : null;
    cache.set(path, data);
    return data;
  } catch {
    return null;
  }
}
const short = (id) => String(id || '').split('/').pop();
const funderAwards = (f, filter = '') => apiGet(`awards?filter=funder.id:${short(f)}${filter}&per-page=25&sort=start_year:desc`);

// --- helpers ---
function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type, x-impersonate-user',
    'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

const NEW_ENTITIES = new Set(['funders', 'awards']);
const NEW_AUTHOR_PROPS = new Set(['awards', 'reported_awards', 'award_reviews']);
const isNewType = (c) => NEW_ENTITIES.has(c.entity) || (c.entity === 'authors' && NEW_AUTHOR_PROPS.has(c.property));
const isFunderCurator = (p) => p.organization_id === ORG_ID && ['owner', 'curator'].includes(p.organization_role) && org.funder_ids.length;

function authorize(p, c) {
  if (isNewType(c) && !featuresFor(p).grant_curation) return [403, { error: 'beta', message: 'Grant curation is in a closed beta.' }];
  if (p.is_admin) return null;
  // merge_into: the curator's own record is the one kept (value) or the one merged away (entity_id).
  const ownSide = org.funder_ids.includes(c.entity_id) || (c.property === 'merge_into' && org.funder_ids.includes(c.value));
  if (c.entity === 'funders' && !(isFunderCurator(p) && ownSide)) {
    return [403, { error: true, message: "You can curate only your own funder's record." }];
  }
  if (c.entity === 'authors' && c.entity_id !== p.author_id) return [403, { error: true, message: 'Only the profile owner can do this.' }];
  return null;
}

function watchReason(p, c) {
  if (c.entity === 'funders' && c.property === 'merge_into') return 'merge_request';
  if (c.entity === 'authors' && c.property === 'reported_awards') return 'reported_award';
  if (c.entity === 'awards' && c.property === 'funder' && c.value && !org.funder_ids.includes(c.value)) return null;
  if (c.entity === 'awards' && c.property === 'funder' && c.value) return 'cross_funder_claim';
  if (c.entity === 'awards' && c.property === 'merge_into') return 'merge_request';
  return null;
}

function addCuration(p, c) {
  const err = authorize(p, c);
  if (err) return { status: err[0], error: err[1].message, body: err[1] };
  let value = c.value === null || c.value === undefined ? null : String(c.value).trim();
  // users-api stores a release ("not ours") as the text 'null'.
  if (c.entity === 'awards' && c.property === 'funder' && !value) value = 'null';
  // A newer row supersedes the pending one in the same slot (last curation wins).
  curations.forEach((r) => {
    const sameSlot = r.entity === c.entity && r.entity_id === c.entity_id && r.property === c.property
      && (c.action === 'replace' || r.value === value);
    if (sameSlot && r.status === 'pending') { r.status = 'superseded'; }
  });
  const row = {
    id: crypto.randomUUID(), user_id: p.id, user_name: p.display_name, entity: c.entity, entity_id: c.entity_id,
    property: c.property, value, previous_value: null, action: c.action, created: now(), status: 'pending',
    is_applied: false, watch_reason: watchReason(p, c), walden: null,
  };
  curations.push(row);
  return { status: 201, row };
}

function visibleRows(p) {
  if (p.is_admin) return curations;
  if (p.organization_id === ORG_ID && ['owner', 'curator'].includes(p.organization_role)) {
    const orgUsers = new Set(Object.values(PERSONAS).filter((x) => x.organization_id === ORG_ID).map((x) => x.id));
    return curations.filter((r) => orgUsers.has(r.user_id));
  }
  return curations.filter((r) => r.user_id === p.id);
}

// --- funder uploads: a small deterministic scan, enough for the GUI's stepper ---
const TARGETS = {
  grants: ['funder_award_id', 'title', 'description', 'amount', 'currency', 'start_date', 'end_date', 'funder_scheme', 'funding_type',
    'lead_investigator_given_name', 'lead_investigator_family_name', 'lead_investigator_orcid', 'institution_name', 'institution_ror', 'doi',
    'landing_page_url', 'lead_investigator_name'],
  links: ['doi', 'pmid', 'work_id', 'funder_award_id', 'award_id', 'action'],
};
const FIELD_GUESSES = [
  [/^(pi|principal investigator|lead investigator|investigator|grant holder)( name)?$/i, 'lead_investigator_name'],
  [/^(award|grant|project)[ _-]?(id|no|number|ref|reference)?$|grant ?number|award ?number/i, 'funder_award_id'],
  [/title/i, 'title'], [/abstract|summary|description/i, 'description'], [/amount|value|budget total|award ?size/i, 'amount'],
  [/currency/i, 'currency'], [/start/i, 'start_date'], [/end|finish/i, 'end_date'], [/scheme|programme|program/i, 'funder_scheme'],
  [/type/i, 'funding_type'], [/orcid/i, 'lead_investigator_orcid'], [/(pi|investigator|holder).*(given|first)/i, 'lead_investigator_given_name'],
  [/(pi|investigator|holder).*(family|last|surname)/i, 'lead_investigator_family_name'],
  [/institution|organi[sz]ation|university/i, 'institution_name'], [/ror/i, 'institution_ror'],
  [/doi/i, 'doi'], [/url|link|landing/i, 'landing_page_url'],
];
const SCAN_RULES = [
  [/e-?mail/i, /@[\w-]+\./, 'email', 'Email addresses'],
  [/phone|tel|mobile/i, /^(\+\d[\d ()-]{7,}|\(\d{2,4}\) ?[\d -]{6,})$/, 'phone', 'Phone numbers'],
  [/address|street|postcode|zip/i, null, 'address', 'Street addresses'],
  [/birth|dob/i, null, 'birth_date', 'Birth dates'],
  [/gender|sex|ethnic/i, null, 'gender_ethnicity', 'Gender or ethnicity'],
  [/status|outcome|decision/i, /^(declined|rejected|unsuccessful|pending|withdrawn)$/i, 'not_funded_status', "Application status values that mean 'not funded'"],
  [/review(er)?|score|rating|panel/i, null, 'reviewer', 'Reviewer names or scores'],
  [/note|comment|budget line|internal/i, null, 'notes', 'Free-text budget or notes'],
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = ''; if (row.some((c) => c !== '')) rows.push(row); row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function multipart(req, buf) {
  const m = (req.headers['content-type'] || '').match(/boundary=(.+)$/);
  if (!m) return {};
  const parts = buf.toString('utf8').split(`--${m[1]}`);
  const out = {};
  parts.forEach((part) => {
    const name = (part.match(/name="([^"]+)"/) || [])[1];
    if (!name) return;
    const idx = part.indexOf('\r\n\r\n');
    out[name] = part.slice(idx + 4).replace(/\r\n$/, '');
    const fn = (part.match(/filename="([^"]*)"/) || [])[1];
    if (fn) out[`${name}__filename`] = fn;
  });
  return out;
}

const COMPLETENESS_FIELDS = ['title', 'description', 'amount', 'currency', 'start_date', 'end_date', 'funder_scheme',
  'funding_type', 'lead_investigator', 'lead_investigator_orcid', 'institution_name', 'doi', 'landing_page_url'];

function computeUpload(u) {
  const [header, ...data] = u.table;
  const keep = new Set(u.keep_columns || []);
  const dropped = new Set(u.scan.flags.filter((f) => !keep.has(f.column)).map((f) => f.column));
  u.scan.flags.forEach((f) => { f.drop = !keep.has(f.column); });
  const idx = (field) => header.findIndex((h) => u.mapping[h] === field && !dropped.has(h));
  const records = [];
  let unreadable = 0;
  data.forEach((r) => {
    const get = (f) => { const i = idx(f); return i >= 0 ? (r[i] || '').trim() : ''; };
    const number = get('funder_award_id');
    if (!number) { unreadable += 1; return; }
    const name = get('lead_investigator_name');
    const [given, ...rest] = name.split(' ');
    records.push({
      funder_award_id: number, title: get('title') || null, description: get('description') || null,
      amount: get('amount') ? Number(String(get('amount')).replace(/[^\d.]/g, '')) : null, currency: get('currency') || null,
      start_date: get('start_date') || null, end_date: get('end_date') || null, funder_scheme: get('funder_scheme') || null,
      funding_type: get('funding_type') || null, doi: get('doi') || null, landing_page_url: get('landing_page_url') || null,
      lead_investigator: (name || get('lead_investigator_family_name')) ? {
        given_name: get('lead_investigator_given_name') || given || null,
        family_name: get('lead_investigator_family_name') || rest.join(' ') || null,
        orcid: get('lead_investigator_orcid') || null,
        affiliation: { name: get('institution_name') || null, ror: get('institution_ror') || null },
        note: 'gdpr',
      } : null,
    });
  });
  const seen = new Set();
  let duplicates = 0;
  records.forEach((r) => { if (seen.has(r.funder_award_id)) duplicates += 1; seen.add(r.funder_award_id); });
  const updates = Math.round(records.length * 0.3);
  const has = (r, f) => f.split('.').reduce((o, k) => (o ? o[k] : null), r) != null;
  const after = {};
  COMPLETENESS_FIELDS.forEach((f) => { after[f] = records.length ? Math.round((100 * records.filter((r) => has(r, f)).length) / records.length) : 0; });
  const before = {};
  COMPLETENESS_FIELDS.forEach((f, i) => { before[f] = Math.max(0, Math.min(after[f], [62, 4, 55, 55, 70, 31, 48, 40, 66, 3, 52, 0, 18][i])); });
  u.preview = { records: records.slice(0, 20), counts: { new: records.length - updates - duplicates, updates, duplicates, unreadable },
    pending: 0, complete: true, unreadable_rows: [], excluded_not_funded: 0 };
  u.targets = TARGETS[u.kind] || TARGETS.grants;
  u.keep_columns = u.keep_columns || [];
  u.completeness = { before, after };
  u.rows = data.length;
  return u;
}

function scanUpload(u) {
  const [header, ...data] = u.table;
  const flags = [];
  header.forEach((h, i) => {
    const values = data.map((r) => r[i] || '');
    SCAN_RULES.forEach(([headerRe, valueRe, reason, why]) => {
      const sample = valueRe ? values.find((v) => valueRe.test(v)) : null;
      if (headerRe.test(h) || sample) {
        if (!flags.some((f) => f.column === h)) {
          flags.push({ column: h, reason, why, sample: (sample || values.find(Boolean) || '').slice(0, 40), drop: true });
        }
      }
    });
  });
  u.scan = { flags };
  u.mapping = {};
  header.forEach((h) => {
    const flagged = flags.some((f) => f.column === h);
    const guess = FIELD_GUESSES.find(([re]) => re.test(h));
    u.mapping[h] = flagged || !guess ? null : guess[1];
  });
  u.columns = header;
  return computeUpload(u);
}

const uploadOut = (u) => {
  const { table, ...rest } = u;
  return rest;
};

// --- private funder reads, built from the public API so links resolve ---
async function reporting(f) {
  const resp = await funderAwards(f, ',lead_investigator.author.id:!null');
  const awards = resp?.results || [];
  const name = (a) => [a.lead_investigator?.given_name, a.lead_investigator?.family_name].filter(Boolean).join(' ');
  const notReported = awards.slice(0, 8).map((a) => ({ award: a.id, investigator_name: name(a), author_id: a.lead_investigator?.author?.id || null }));
  const byAward = awards.slice(0, 15).map((a, i) => ({
    award: a.id, funder_award_id: a.funder_award_id, title: a.display_name, investigator_name: name(a),
    author_id: a.lead_investigator?.author?.id || null, claimed: i % 4 !== 0, reviewed_this_year: i % 3 === 0,
    confirmations: (i * 3) % 7, rejections: i % 2, additions: i % 3,
  }));
  const mine = curations.filter((r) => r.entity === 'authors' && r.property === 'award_reviews');
  return {
    funder: f, awardees: resp?.meta?.count || 0, awardees_claimed: Math.round((resp?.meta?.count || 0) * 0.18),
    grants_reviewed_this_year: byAward.filter((b) => b.reviewed_this_year).length + mine.length,
    confirmations: 41, rejections: 6, additions: 17, not_reported: notReported, by_award: byAward,
    awards_read: awards.length, awards_total: resp?.meta?.count || 0, complete: true, computed_at: '2026-12-06T02:00:00Z',
    reminders_enabled: false,
  };
}

async function inbox(f) {
  const resp = await funderAwards(f);
  const awards = resp?.results || [];
  const rec = await apiGet(`funders/${short(f)}`);
  const others = rec ? await apiGet(`awards?search=${encodeURIComponent(rec.display_name)}&filter=funder.id:!${short(f)}&per-page=5`) : null;
  const toItem = (r) => ({ id: r.id, entity: r.entity, entity_id: r.entity_id, property: r.property, value: r.value, action: r.action,
    created: r.created, status: r.status, walden: null, by: 'you', by_funder: null, watch_reason: r.watch_reason });
  return {
    funder: f,
    claims_by_others: [],
    your_claims: curations.filter((r) => r.entity === 'awards' && r.property === 'funder' && r.value === f).map(toItem),
    reported_awards_waiting: curations.filter((r) => r.entity === 'authors' && r.property === 'reported_awards' && r.action === 'add'
      && (() => { try { return JSON.parse(r.value).funder === f; } catch { return false; } })())
      .map((r) => ({ ...toItem(r), by: 'researcher', curation_id: r.id, author_id: r.entity_id, ...JSON.parse(r.value) })),
    links_changed_after_you: awards.slice(0, 2).filter((a) => a.funded_outputs?.length).map((a, i) => ({
      id: `chg-${i}`, entity: 'works', entity_id: a.funded_outputs[0], property: 'awards', action: 'remove', value: a.id,
      created: '2026-12-04T10:00:00Z', status: 'pending', by: 'researcher', by_funder: null })),
    suggested_claims: (others?.results || []).slice(0, 5).map((a) => ({
      award: a.id, number: a.funder_award_id, title: a.display_name, current_funder: a.funder?.id, outputs: 0, works_count: null,
      reason: 'fits_format', funder: f })),
    unresolved_numbers: [{ number: `${(awards[0]?.funder_award_id || 'X-1').split('-')[0]}-UNMATCHED-1`, works_count: 3,
      example_work: awards[0]?.funded_outputs?.[0] || null, funder: f }],
    receipts: curations.filter((r) => ['funders', 'awards'].includes(r.entity)).slice(-10)
      .map((r) => ({ ...toItem(r), walden: { outcome: 'applied', reason: null } })),
    funders: [f], walden_exports_available: true,
  };
}

const SOURCES = ['funder_data', 'publisher_metadata', 'acknowledgement_text', 'europe_pmc', 'researcher', 'funder_curation'];
// One grant (?award=G) or one work (?work=W), as users-api serves walden's export.
function linkSources(url) {
  const work = url.searchParams.get('work');
  const award = url.searchParams.get('award');
  const id = work || award || '';
  const pick = (s) => SOURCES[[...s].reduce((n, ch) => n + ch.charCodeAt(0), 0) % SOURCES.length];
  return { award, work, available: true, results: [{ work: work ? `https://openalex.org/${work}` : null, award: award ? `https://openalex.org/${award}` : null, source: pick(id) }] };
}

async function dataHealth(f) {
  const sf = short(f);
  const [byYear, byProv] = await Promise.all([
    apiGet(`awards?filter=funder.id:${sf}&group_by=start_year&per-page=200`),
    apiGet(`awards?filter=funder.id:${sf}&group_by=provenance`),
  ]);
  const total = (byProv?.group_by || []).reduce((s, g) => s + g.count, 0);
  const months = [];
  for (let i = 0; i < 18; i += 1) {
    const d = new Date(Date.UTC(2025, 6 + i, 1));
    months.push({ month: d.toISOString().slice(0, 7), count: i === 0 ? Math.round(total * 0.8) : Math.round((total * 0.2) / 17) });
  }
  // walden's data_health payload (notebooks/funders/curations/funder_exports.py), as users-api passes it through.
  return {
    funder: f, as_of: '2026-12-06', run_date: '2026-12-06',
    records_by_start_year: (byYear?.group_by || []).map((g) => ({ year: +g.key, count: g.count })),
    records_by_created_month: months,
    by_provenance: (byProv?.group_by || []).map((g) => ({ provenance: g.key, source: g.key.endsWith('_opendata') ? 'funder_data' : 'paper_metadata', count: g.count })),
    records_total: total, field_completeness: { title: 0.99, description: 0.04, amount: 0.97 }, field_completeness_counts: {},
    duplicate_funder_records: FUNDERS.filter((x) => x !== f),
    likely_duplicates: [], likely_duplicates_count: 0, unresolved_numbers: 12, numbers_not_fitting_patterns: 0,
  };
}

// --- routes ---
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204);
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname.replace(/\/$/, '');
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const persona = PERSONAS[token] || null;
  const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : null;
  const json = () => { try { return JSON.parse(body.toString('utf8') || '{}'); } catch { return {}; } };

  // public
  let m = path.match(/^\/funders\/(F\d+)\/data-health$/);
  if (m && req.method === 'GET') {
    if (DATA_HEALTH === 'none') return send(res, 404, { error: true, message: 'No data-health export for this funder yet.' });
    return send(res, 200, await dataHealth(`https://openalex.org/${m[1]}`));
  }
  if (path === '/plans') return send(res, 200, []);
  if (!persona) return send(res, 401, { error: true, message: 'Must be logged in.' });

  if (path === '/users/me' && req.method === 'GET') return send(res, 200, me(persona));
  if (path === '/saved-search' || path === '/serp-view' || path === '/plans') return send(res, 200, []);

  if (path === '/curations' && req.method === 'GET') {
    let rows = visibleRows(persona);
    const q = Object.fromEntries(url.searchParams);
    if (q.user_id) rows = rows.filter((r) => r.user_id === q.user_id);
    if (q.entity) rows = rows.filter((r) => r.entity === q.entity);
    if (q.value) rows = rows.filter((r) => r.value === q.value);
    if (q.action) rows = rows.filter((r) => r.action === q.action);
    if (q.status) rows = rows.filter((r) => q.status.split(',').includes(r.status));
    if (q.q) rows = rows.filter((r) => short(r.entity_id).toUpperCase() === q.q.toUpperCase() || short(r.value || '').toUpperCase() === q.q.toUpperCase());
    if (q.watch === 'true') {
      if (!persona.is_admin) return send(res, 403, { error: true, message: 'Staff only.' });
      rows = rows.filter((r) => r.watch_reason);
    }
    rows = [...rows].sort((a, b) => (a.created < b.created ? 1 : -1));
    const per = +(q.per_page || 25);
    const page = +(q.page || 1);
    return send(res, 200, { meta: { count: Math.min(per, rows.length), total_count: rows.length, total_pages: Math.max(1, Math.ceil(rows.length / per)), page, per_page: per },
      results: rows.slice((page - 1) * per, page * per) });
  }
  m = path.match(/^\/curations\/([\w-]+)$/);
  if (m && req.method === 'GET') {
    const row = visibleRows(persona).find((r) => r.id === m[1]);
    return row ? send(res, 200, row) : send(res, 404, { error: true, message: 'Not found' });
  }
  if (m && req.method === 'DELETE') return send(res, 400, { error: true, message: 'Submit a new curation instead.' });
  if (path === '/curations' && req.method === 'POST') {
    const payload = json();
    if (Array.isArray(payload)) {
      const results = payload.map((c, index) => {
        const r = addCuration(persona, c);
        return r.row ? { index, status: 201, curation: r.row } : { index, status: r.status, error: r.error };
      });
      return send(res, 207, { summary: { total: results.length }, results });
    }
    const r = addCuration(persona, payload);
    return r.row ? send(res, 201, r.row) : send(res, r.status, r.body);
  }

  m = path.match(/^\/organizations\/([\w-]+)(\/funder-policy)?$/);
  if (m) {
    if (m[1] !== ORG_ID) return send(res, 404, { error: true, message: 'Not found' });
    if (req.method === 'GET') return send(res, 200, { ...org, member_count: 1 });
    if (req.method === 'PATCH' && m[2]) {
      if (!isFunderCurator(persona) && !persona.is_admin) return send(res, 403, { error: true, message: 'Funder curators only.' });
      org.funder_policy = json();
      return send(res, 200, { ...org });
    }
    if (req.method === 'PATCH') {
      const b = json();
      if ('funder_ids' in b && !persona.is_admin) return send(res, 403, { error: true, message: 'Admins only.' });
      Object.assign(org, b);
      return send(res, 200, { ...org });
    }
  }

  if (!featuresFor(persona).grant_curation) return send(res, 403, { error: 'beta', message: 'Grant curation is in a closed beta.' });

  if (path === '/funder-uploads' && req.method === 'POST') {
    const form = multipart(req, body);
    const table = parseCsv(form.file || '');
    if (!table.length) return send(res, 400, { error: true, message: "We couldn't read that file. Upload a CSV with a header row." });
    const u = scanUpload({ id: crypto.randomUUID(), kind: form.kind, funder: form.funder, status: 'scanned', table,
      filename: form.file__filename, created: now(), agreed_by: null, loaded_at: null });
    uploads.push(u);
    return send(res, 201, uploadOut(u));
  }
  if (path === '/funder-uploads' && req.method === 'GET') {
    return send(res, 200, uploads.filter((u) => !url.searchParams.get('funder') || u.funder === url.searchParams.get('funder'))
      .map((u) => ({ id: u.id, kind: u.kind, status: u.status, rows: u.rows, created: u.created, agreed_by: u.agreed_by, loaded_at: u.loaded_at, filename: u.filename })));
  }
  m = path.match(/^\/funder-uploads\/([\w-]+)(\/agree)?$/);
  if (m) {
    const u = uploads.find((x) => x.id === m[1]);
    if (!u) return send(res, 404, { error: true, message: 'Not found' });
    if (req.method === 'PATCH') {
      const b = json();
      if (b.mapping) u.mapping = { ...u.mapping, ...b.mapping };
      if (b.keep_columns) u.keep_columns = b.keep_columns;
      return send(res, 200, uploadOut(computeUpload(u)));
    }
    if (req.method === 'POST' && m[2]) {
      const b = json();
      if (!b.confidentiality || !b.cc0 || !String(b.name || '').trim()) {
        return send(res, 400, { error: true, message: 'Both statements must be ticked and a name typed.' });
      }
      u.status = 'agreed';
      u.agreed_by = String(b.name).trim();
      u.agreement = { user_id: persona.id, name: u.agreed_by, at: now(), statement_version: '2026-12-06', file_sha256: crypto.createHash('sha256').update(JSON.stringify(u.table)).digest('hex') };
      return send(res, 200, uploadOut(u));
    }
  }

  m = path.match(/^\/funders\/(F\d+)\/(reporting|inbox|link-sources|reminders)$/);
  if (m) {
    const f = `https://openalex.org/${m[1]}`;
    if (!persona.is_admin && !(isFunderCurator(persona) && org.funder_ids.includes(f))) return send(res, 403, { error: true, message: "Not your funder." });
    if (m[2] === 'reporting') return send(res, 200, await reporting(f));
    if (m[2] === 'inbox') return send(res, 200, await inbox(f));
    if (m[2] === 'link-sources') return send(res, 200, linkSources(url));
    if (m[2] === 'reminders') return send(res, 200, { funder: f, enabled: false, sent: 0, count: 2, recipients: [], message: 'Reminders are off for now: this is who they would go to.' });
  }

  return send(res, 404, { error: true, message: `mock: no route for ${req.method} ${path}` });
});

server.listen(PORT, () => console.log(`mock users-api (oxjob #3033) on http://localhost:${PORT}; personas: ${Object.keys(PERSONAS).join(', ')}`));
