import { ref } from 'vue';
import axios from 'axios';
import { everyWorkParam, worksMerged } from '@/worksCorpus';

const OX_PREFIX = 'https://openalex.org/';

// Where an author works now (oxjob #4071): the author field, and the property of its curations. The filter keys
// (`current_institutions.id` ...) are in facetConfigs.js.
export const CURRENT_INSTITUTIONS = 'current_institutions';

export function shortId(url) {
  if (!url) return '';
  return String(url).replace(OX_PREFIX, '');
}

const ENDPOINT_BY_TYPE = {
  institution: 'institutions',
  author: 'authors',
  work: 'works',
  // Grant curation (oxjob #3033).
  funder: 'funders',
  award: 'awards',
};

export function oxEntityUrl(ref) {
  const endpoint = ENDPOINT_BY_TYPE[ref?.type];
  if (!endpoint || !ref.id) return null;
  return `${OX_PREFIX}${endpoint}/${shortId(ref.id)}`;
}

// works add-author property looks like:
//   authorships[raw_author_name="Jane Doe"].author.id
function parseRawAuthorName(property) {
  if (!property) return null;
  const m = String(property).match(/raw_author_name="([^"]*)"/);
  return m ? m[1] : null;
}

// Maps the composite (entity, action, property) → a render descriptor.
// Each *Ref is { type: 'institution'|'author'|'work'|'text', id|text }.
// `previousTargetRef` is the live OpenAlex value snapshotted at submit time
// (oxjob #241's `previous_value` column). Populated only for `replace`
// actions where the prior state is a meaningful scalar; null otherwise.
// Grant curation rows (oxjob #3033): readable verbs per (entity, property, action).
const GRANT_LABELS = {
  'works|awards': { add: 'Link grant', remove: 'Unlink grant', target: 'award' },
  'works|funders': { add: 'Link funder', remove: 'Unlink funder', target: 'funder' },
  'funders|alternate_names': { add: 'Add name variant', remove: 'Remove name variant', target: 'text' },
  'funders|excluded_names': { add: 'Add name not to match', remove: 'Remove name not to match', target: 'text' },
  'funders|award_id_patterns': { add: 'Add grant-number format', remove: 'Remove grant-number format', target: 'text' },
  'funders|description': { replace: 'Set description', target: 'text' },
  'funders|merge_into': { add: 'Request merge into', target: 'funder' },
  'awards|funder': { replace: 'Move to funder', target: 'funder' },
  'awards|merge_into': { replace: 'Merge into', target: 'award' },
  'authors|awards': { add: 'Add grant to profile', remove: 'Remove from grant', target: 'award' },
  'authors|reported_awards': { add: 'Report grant not in OpenAlex', remove: 'Withdraw reported grant', target: 'reported' },
  'authors|award_reviews': { add: 'Mark grant reviewed', target: 'award' },
};
const AWARD_FACTS = ['amount', 'currency', 'title', 'description', 'start_date', 'end_date', 'funder_scheme', 'funding_type', 'lead_investigator'];

function reportedText(value) {
  try {
    const v = JSON.parse(value);
    return `${v.number || '?'}${v.title ? ` · ${v.title}` : ''} (${String(v.funder || '').split('/').pop()})`;
  } catch {
    return value;
  }
}

function grantDescriptor({ entity, action, property, entityId, value, previousValue }) {
  const headerType = { funders: 'funder', awards: 'award', authors: 'author', works: 'work' }[entity];
  if (entity === 'awards' && AWARD_FACTS.includes(property)) {
    const leadIsAuthor = property === 'lead_investigator' && /\/A\d+$|^A\d+$/i.test(String(value || ''));
    return {
      kindLabel: 'Grant',
      headerRef: { type: 'award', id: entityId },
      actionLabel: `Set ${property.replace(/_/g, ' ')}`,
      targetRef: leadIsAuthor ? { type: 'author', id: value } : { type: 'text', text: value === null || value === '' ? '(cleared)' : String(value) },
      previousTargetRef: previousValue ? { type: 'text', text: previousValue } : null,
      rawAuthorName: null,
    };
  }
  const labels = GRANT_LABELS[`${entity}|${property}`];
  if (!labels) return null;
  let targetRef;
  if (labels.target === 'text') targetRef = { type: 'text', text: value };
  else if (labels.target === 'reported') targetRef = { type: 'text', text: reportedText(value) };
  else if (!value || value === 'null') targetRef = { type: 'text', text: entity === 'awards' && property === 'funder' ? '(not ours: release)' : '—' };
  else targetRef = { type: labels.target, id: value };
  return {
    kindLabel: { funder: 'Funder', award: 'Grant', author: 'Author', work: 'Work' }[headerType],
    headerRef: { type: headerType, id: entityId },
    actionLabel: labels[action] || action,
    targetRef,
    previousTargetRef: previousValue && labels.target !== 'text' ? { type: labels.target, id: previousValue } : null,
    rawAuthorName: null,
  };
}

export function curationDescriptor(curation) {
  const { entity, action, property, entity_id: entityId, value, previous_value: previousValue } = curation || {};

  const grant = grantDescriptor({ entity, action, property, entityId, value, previousValue });
  if (grant) return grant;

  if (entity === 'ras') {
    return {
      kindLabel: 'Affiliation',
      headerRef: { type: 'text', text: entityId },
      actionLabel: action === 'add' ? 'Link' : 'Unlink',
      targetRef: { type: 'institution', id: value },
      previousTargetRef: null,
      rawAuthorName: null,
    };
  }

  // Where the author works now (oxjob #4071): one institution added or removed.
  if (entity === 'authors' && property === CURRENT_INSTITUTIONS) {
    return {
      kindLabel: 'Author',
      headerRef: { type: 'author', id: entityId },
      actionLabel: `${actionMeta(action).label} current institution`,
      targetRef: { type: 'institution', id: value },
      previousTargetRef: null,
      rawAuthorName: null,
    };
  }

  if (entity === 'authors') {
    return {
      kindLabel: 'Author',
      headerRef: { type: 'author', id: entityId },
      actionLabel: 'Rename',
      targetRef: { type: 'text', text: value },
      previousTargetRef: previousValue ? { type: 'text', text: previousValue } : null,
      rawAuthorName: null,
    };
  }

  if (entity === 'works') {
    if (action === 'replace') {
      const rawName = parseRawAuthorName(property);
      return {
        kindLabel: 'Work',
        headerRef: { type: 'work', id: entityId },
        actionLabel: rawName ? `Add author "${rawName}"` : 'Add author',
        targetRef: { type: 'author', id: value },
        previousTargetRef: previousValue ? { type: 'author', id: previousValue } : null,
        rawAuthorName: rawName,
      };
    }
    return {
      kindLabel: 'Work',
      headerRef: { type: 'work', id: entityId },
      actionLabel: 'Remove author',
      targetRef: { type: 'author', id: value },
      previousTargetRef: null,
      rawAuthorName: null,
    };
  }

  return {
    kindLabel: entity || 'Curation',
    headerRef: { type: 'text', text: entityId },
    actionLabel: action || '',
    targetRef: { type: 'text', text: value },
    previousTargetRef: null,
    rawAuthorName: null,
  };
}

// Curation entity → badge collection + icon (icons match entityConfigs.js canon).
const ENTITY_META = {
  ras: { label: 'Affiliation', icon: 'mdi-map-marker-outline' },
  authors: { label: 'Author', icon: 'mdi-account-outline' },
  works: { label: 'Work', icon: 'mdi-file-document-outline' },
  institution: { label: 'Institution', icon: 'mdi-town-hall' },
  // Grant curation (oxjob #3033).
  funders: { label: 'Funder', icon: 'mdi-cash-multiple' },
  awards: { label: 'Grant', icon: 'mdi-hand-coin-outline' },
};
export function entityMeta(entity) {
  return ENTITY_META[entity] || { label: entity || 'Curation', icon: 'mdi-help-circle-outline' };
}

// Icon for a resolved-entity ref (used in front of the name in the Entity and
// New value columns). Text refs (free-text RAS strings, rename target) get none.
const REF_TYPE_ICON = {
  institution: ENTITY_META.institution.icon,
  author: ENTITY_META.authors.icon,
  work: ENTITY_META.works.icon,
  funder: ENTITY_META.funders.icon,
  award: ENTITY_META.awards.icon,
};
export function refIcon(ref) {
  return REF_TYPE_ICON[ref?.type] || '';
}

// Raw curation verb → display collection + icon. DB only ever has
// add/remove/replace. No color-coding (uniform default tone).
const ACTION_META = {
  add: { label: 'Add', icon: 'mdi-plus-thick' },
  remove: { label: 'Remove', icon: 'mdi-trash-can-outline' },
  replace: { label: 'Replace', icon: 'mdi-pen' },
};
export function actionMeta(action) {
  return ACTION_META[action] || { label: action || '—', icon: 'mdi-help-circle-outline' };
}

// An edit in one sentence, where a verb and a property name don't say it: "Added Boston University as a current
// institution" (oxjob #4071). '' for every other kind of edit. `entityMap` is useEntityResolver's.
export function curationSentence(curation, entityMap = {}) {
  if (curation?.entity !== 'authors' || curation.property !== CURRENT_INSTITUTIONS) return '';
  const verb = { add: 'Added', remove: 'Removed' }[curation.action];
  if (!verb) return '';
  return `${verb} ${entityMap[curation.value]?.display_name || shortId(curation.value)} as a current institution`;
}

// Single source of truth for the curation lifecycle display (oxjob #198).
// Driven by `curation.status`, the one word users-api serves for a row
// (curation_status.derived_status, oxjob #2009); the GUI, the MCP server and
// the help docs give each word the same meaning:
//   pending     waiting: under a week old, or the checker hasn't looked yet.
//   timed_out   over a week old and checked, but not seen live yet. Not an
//               error and not final: the checker keeps looking.
//   applied     seen live once. History: a later edit can change it.
//   superseded  a newer edit to the same item replaced it; it never applies.
//               `curation.superseded_by` names that edit (oxjob #1458).
//   not_applied (from the apply receipt, oxjob #2007) the data pipeline
//               won't apply it, e.g. the work was merged away.
// Anything unknown/missing falls back to the pending presentation.
const STATUS_META = {
  applied: { label: 'Applied', icon: 'mdi-check-circle', color: 'success' },
  superseded: { label: 'Superseded', icon: 'mdi-swap-horizontal', color: 'medium-emphasis' },
  timed_out: { label: 'Not seen live yet', icon: 'mdi-clock-alert-outline', color: 'warning' },
  pending: { label: 'Pending', icon: 'mdi-clock-outline', color: 'medium-emphasis' },
  not_applied: { label: 'Not applied', icon: 'mdi-cancel', color: 'medium-emphasis' },
};
export function statusMeta(curation) {
  return STATUS_META[curation?.status] || STATUS_META.pending;
}

// Still waiting to take effect: pending or timed_out. A superseded or
// not_applied row never will and an applied one already did, so none of
// those is "pending" anywhere (oxjob #2009: one user's 15 superseded adds
// showed as "15 pending" on their profile forever).
export function isOpenCuration(curation) {
  return curation?.status === 'pending' || curation?.status === 'timed_out';
}

// What the snackbar says about the items POST /curations refused, with users-api's own reasons: a librarian whose
// edits a researcher's own curation stops has to learn that, not just a count (oxjob #2114).
export function refusedText(errors) {
  const reasons = [...new Set(errors.map((e) => e.error).filter(Boolean))];
  return [`${errors.length} couldn't be submitted.`, ...reasons.slice(0, 2)].join(' ');
}

// The newest curation per item, as the data pipeline resolves them (latest wins). `keyOf` names a row's item.
export function latestCurationBy(curations, keyOf) {
  const latest = {};
  (curations || []).forEach((c) => {
    const key = keyOf(c);
    const prev = latest[key];
    // Newer by (created, id), as the pipeline orders; ISO timestamps compare
    // as strings, and a missing created counts as oldest.
    const a = c.created || '';
    const b = prev?.created || '';
    if (!prev || a > b || (a === b && String(c.id) > String(prev.id))) latest[key] = c;
  });
  return latest;
}

// The newest curation per work (a removal loses to a newer claim of the same
// author, oxjob #1430). For curations about ONE author (fetchAuthorCurations),
// so every row is about (work, that author). Returns { shortWorkId: curation }.
export function latestCurationPerWork(curations, shortWorkId) {
  return latestCurationBy(curations, (c) => shortWorkId(c.entity_id));
}

// The works behind an author's open curations, fetched by id so the pending
// view can show them. include_xpac=true: the list endpoint drops
// expansion-corpus (xpac) works unless asked, while Add works finds and
// submits them (AddWorksSearch.vue), so without it a registered add of an
// xpac work never showed as pending and the owner re-added it (oxjob #2974).
export function worksByIdsUrl(apiBase, shortIds) {
  return `${apiBase}/works?filter=ids.openalex:${shortIds.join('|')}&${everyWorkParam()}=true&per_page=50`;
}

// Query params for a record page's works list. On an author's own page the
// owner sees every corpus (corpus=all), so Remove reaches expansion-corpus
// (xpac) works too; before, only the default corpus listed, so an owner could
// not remove the xpac works on their profile (oxjob #2976).
// Everyone else keeps the default list. Once the corpora merge (oxjob #1437) the
// default holds the xpac works, and only the parts of other works need asking for.
export function entityWorksListParams({ filter, sort, perPage, page, owner }) {
  const params = { filter, sort, 'per-page': perPage, page };
  if (owner) Object.assign(params, worksMerged() ? { include_parts: 'true' } : { corpus: 'all' });
  return params;
}

// Human-readable name for the curated property. Grows as new properties ship —
// extend PROPERTY_LABELS; the raw_author_name form needs the regex special-case.
const PROPERTY_LABELS = {
  institution_ids: 'institution',
  display_name: 'display name',
  'authorships.author.id': 'author',
  // Grant curation (oxjob #3033).
  alternate_names: 'name variant',
  excluded_names: 'name not to match',
  award_id_patterns: 'grant-number format',
  merge_into: 'merge',
  reported_awards: 'grant not in OpenAlex',
  award_reviews: 'grant review',
  funder_scheme: 'scheme',
  funding_type: 'funding type',
  start_date: 'start date',
  end_date: 'end date',
  lead_investigator: 'lead investigator',
};

// A curation's property in plain words, by entity where the same name means two things (works.awards are grant
// links; authors.awards are grants on a profile).
const ENTITY_PROPERTY_LABELS = {
  [`authors|${CURRENT_INSTITUTIONS}`]: 'current institution',
  'works|awards': 'grant',
  'works|funders': 'funder',
  'authors|awards': 'grant on profile',
  'awards|funder': 'funder',
};

function singularize(word) {
  if (/ies$/.test(word)) return word.replace(/ies$/, 'y');
  if (/ses$/.test(word)) return word.replace(/es$/, '');
  if (/s$/.test(word)) return word.replace(/s$/, '');
  return word;
}

// Human-readable summary of a (possibly gnarly) property path. Examples:
//   authorships[raw_author_name="Jane Doe"].author.id
//     → 'author'   (the raw name bloats the table column; it's still in the
//                   tooltip's raw-property line and on the detail page)
//   institution_ids → 'institution'   (simple map)
//   anything unmapped → returned verbatim (col 3 shows the raw form too)
export function propertyLabel(curation) {
  const p = curation?.property || '';
  const byEntity = ENTITY_PROPERTY_LABELS[`${curation?.entity}|${p}`];
  if (byEntity) return byEntity;
  if (PROPERTY_LABELS[p]) return PROPERTY_LABELS[p];
  // generic  prefix[key="value"].rest  notation
  const m = p.match(/^(\w+)\[(\w+)="([^"]*)"\]/);
  if (m) {
    const [, prefix, key, val] = m;
    if (key === 'raw_author_name') return 'author';
    return `${singularize(prefix)} with ${key} "${val}"`;
  }
  return p || '—';
}

export function formatExactDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

export function formatRelativeDate(dateStr) {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  const diffSeconds = Math.floor((Date.now() - date) / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);
  if (diffSeconds < 60) return 'just now';
  if (diffMinutes === 1) return '1 minute ago';
  if (diffMinutes < 60) return `${diffMinutes} minutes ago`;
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffWeeks === 1) return '1 week ago';
  if (diffWeeks < 5) return `${diffWeeks} weeks ago`;
  if (diffMonths === 1) return '1 month ago';
  if (diffMonths < 12) return `${diffMonths} months ago`;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// Compact relative age for dense table cells: 5m / 15h / 42d / 3w / 8mo / 2y.
export function formatRelativeShort(dateStr) {
  if (!dateStr) return '—';
  const diffSeconds = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (diffSeconds < 60) return 'now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks}w`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo`;
  return `${Math.floor(diffDays / 365)}y`;
}

const SELECT_BY_ENDPOINT = {
  institutions: 'id,display_name,geo',
  authors: 'id,display_name,last_known_institutions',
  works: 'id,display_name,publication_year',
  funders: 'id,display_name,country_code',
  awards: 'id,display_name,funder_award_id,funder',
};

// Why a staff watch-list row is there (oxjob #3033, CONTRACT.md §3).
export const WATCH_REASONS = {
  cross_funder_claim: 'Claimed from another funder',
  variant_collision: "Name variant matches another funder",
  reported_award: 'Researcher-reported grant',
  merge_request: 'Merge request',
  bulk_large: 'Large bulk upload',
  flip: 'Changed 3+ times in 30 days',
};
export const watchReasonLabel = (r) => WATCH_REASONS[r] || r || '';

// Resolves OX URLs in a list of curations to display names/subtitles, batched
// by entity type (one request per type per page), same pattern the RAS card
// used for institutions. Falls back to raw value when unresolved.
export function useEntityResolver() {
  const entityMap = ref({}); // { fullOxUrl: { id, display_name, subtitle, type } }

  async function resolve(curationsList) {
    const buckets = { institutions: [], authors: [], works: [], funders: [], awards: [] };

    for (const c of curationsList || []) {
      const d = curationDescriptor(c);
      for (const r of [d.headerRef, d.targetRef, d.previousTargetRef]) {
        const endpoint = ENDPOINT_BY_TYPE[r?.type];
        if (!endpoint || !r.id || entityMap.value[r.id]) continue;
        const sid = shortId(r.id);
        if (sid && !buckets[endpoint].includes(sid)) buckets[endpoint].push(sid);
      }
    }

    await Promise.all(Object.entries(buckets).map(async ([endpoint, ids]) => {
      if (!ids.length) return;
      try {
        const idFilter = endpoint === 'awards' ? 'id' : 'openalex';
        const res = await axios.get(
          `https://api.openalex.org/${endpoint}?filter=${idFilter}:${ids.join('|')}` +
          `&select=${SELECT_BY_ENDPOINT[endpoint]}&per_page=${ids.length}`
        );
        for (const item of res.data.results || []) {
          let subtitle = '';
          if (endpoint === 'institutions') {
            subtitle = item.geo?.city || item.geo?.country || '';
          } else if (endpoint === 'authors') {
            subtitle = item.last_known_institutions?.[0]?.display_name || '';
          } else if (endpoint === 'works') {
            subtitle = item.publication_year ? String(item.publication_year) : '';
          } else if (endpoint === 'funders') {
            subtitle = item.country_code || '';
          } else if (endpoint === 'awards') {
            subtitle = [item.funder_award_id, item.funder?.display_name].filter(Boolean).join(' · ');
          }
          entityMap.value[item.id] = {
            id: item.id,
            display_name: item.display_name || item.funder_award_id,
            subtitle,
            type: endpoint,
          };
        }
      } catch (e) {
        console.warn(`Failed to fetch ${endpoint} names:`, e);
      }
    }));
  }

  return { entityMap, resolve };
}
