<template>
  <div class="data-health">
    <div v-if="exportInfo" class="text-caption text-medium-emphasis mb-3">{{ exportInfo }}</div>

    <!-- Records over time -->
    <div class="fv-h">Grant records over time</div>
    <div class="grid2 mb-5">
      <div class="panel">
        <year-bars title="By start year" :buckets="byStartYear.buckets" :api="byStartYear.url" unit="grants" :loading="loading"
                   :csv-name="`data-health-by-start-year-${F}.csv`" />
      </div>
      <div class="panel">
        <year-bars title="By when we first got them" :buckets="byCreated" unit="new records" :loading="loading"
                   :csv-name="`data-health-by-month-${F}.csv`" empty="Shown once our nightly data-health export has run for this funder." />
      </div>
    </div>

    <!-- Sources -->
    <div class="fv-h">Where they come from</div>
    <div class="panel mb-5">
      <bar-list :items="sources.items" :api="sources.url" :loading="loading" :csv-name="`data-health-sources-${F}.csv`" />
      <div v-if="curator" class="fix-line">
        Fix this: <router-link :to="fixLink('upload')">submit your grant data</router-link>, or point us at your public data.
      </div>
    </div>

    <!-- Completeness -->
    <div class="fv-h">Field completeness</div>
    <div class="panel mb-5">
      <div class="table-wrap">
        <table class="t">
          <thead><tr><th>Field</th><th class="num">Grants with it</th><th class="num">Share</th><th /><th v-if="curator" /></tr></thead>
          <tbody>
            <tr v-for="r in completeness" :key="r.field">
              <td>{{ r.label }}</td>
              <td class="num"><api-number :value="r.count" :to="r.to" :api="r.api" /></td>
              <td class="num">{{ fmtPct(r.pct) }}<span v-if="r.sampled" class="sampled" title="Estimated from a sample of recent grants">*</span></td>
              <td class="bar-cell"><div class="cbar"><div class="cbar-f" :style="{ width: `${r.pct || 0}%` }" /></div></td>
              <td v-if="curator" class="nowrap"><router-link v-if="(r.pct ?? 100) < 80" :to="fixLink(r.fix)" class="fix">fix this</router-link></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="text-caption text-medium-emphasis mt-1">
        Out of <api-number :value="total.count" :to="serpRoute('awards', `funder.id:${F}`)" :api="total.url" /> grant records.
        <span v-if="completeness.some((r) => r.sampled)">* estimated from the {{ sampleSize }} most recent grants; the API can't filter on these fields.</span>
      </div>
    </div>

    <!-- Linkage -->
    <div class="fv-h">Linkage</div>
    <div class="grid2 mb-5">
      <div class="panel">
        <year-bars title="Grants with at least one output, by start year" :buckets="withOutputs" percent unit="% of grants" :loading="loading"
                   :csv-name="`data-health-outputs-by-year-${F}.csv`" count-label="with_outputs" />
      </div>
      <div class="panel">
        <div class="tiles">
          <stat-tile label="Works naming you that carry one of your grant numbers" :value="linkPct" :to="serpRoute('works', `awards.funder_id:${F}`)"
                     :api="worksWithNumber.url" :sub="`${fmt(worksWithNumber.count)} of ${fmt(worksNaming.count)} works`" :loading="loading" />
          <stat-tile label="Unresolved grant numbers" :value="unresolved" :loading="loading"
                     :sub="unresolved === null ? 'From our nightly export' : 'In works naming you, matching none of your grants'" />
        </div>
        <div v-if="curator && unresolved" class="fix-line">Fix this: <router-link :to="fixLink('formats')">add your grant-number formats</router-link>.</div>
      </div>
    </div>

    <!-- Issues -->
    <div class="fv-h">Issues</div>
    <div class="panel">
      <div class="issue">
        <div class="issue-head">Duplicate funder records <span class="issue-n">{{ dupFunders.length }}</span></div>
        <div v-for="d in dupFunders" :key="d.id" class="text-body-2">
          <router-link :to="`/funders/${shortFunderId(d.id)}`">{{ d.display_name || shortFunderId(d.id) }}</router-link>
          <span class="text-medium-emphasis"> · {{ shortFunderId(d.id) }}<span v-if="d.awards_count != null"> · {{ fmt(d.awards_count) }} grants</span><span v-if="d.works_count != null"> · {{ fmt(d.works_count) }} works</span></span>
          <router-link v-if="curator" :to="fixLink('merge')" class="fix ml-2">fix this</router-link>
        </div>
        <div v-if="!dupFunders.length" class="text-body-2 text-medium-emphasis">None found.</div>
      </div>
      <div class="issue">
        <div class="issue-head">Likely duplicate grants <span class="issue-n">{{ dupGrantsCount }}</span></div>
        <div v-for="d in dupGrants.slice(0, 10)" :key="d.key" class="text-body-2">
          <template v-if="d.number">
            <span class="mono">{{ d.number }}</span> ·
            <router-link :to="serpRoute('awards', `funder.id:${F},funder_award_id:${encodeURIComponent(d.number)}`)">{{ d.count }} records</router-link>
          </template>
          <template v-else>
            {{ d.reason }}:
            <router-link v-for="g in d.awards" :key="g" :to="`/awards/${shortAwardId(g)}`" class="mono mr-1">{{ shortAwardId(g) }}</router-link>
          </template>
          <router-link v-if="curator" :to="fixLink('grants')" class="fix ml-2">fix this</router-link>
        </div>
        <div v-if="!dupGrants.length" class="text-body-2 text-medium-emphasis">None found{{ exportData ? '' : ` in the ${fmt(dupSample)} most recent grants` }}.</div>
      </div>
      <div class="issue">
        <div class="issue-head">Grant numbers that don't fit your format <span class="issue-n">{{ notFitting ?? '—' }}</span></div>
        <div class="text-body-2 text-medium-emphasis">
          {{ notFitting === null ? 'From our nightly export, once you have grant-number formats on file.' : 'Numbers we hold for you that match none of your formats.' }}
          <router-link v-if="curator" :to="fixLink('formats')" class="fix ml-1">fix this</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Data health for one funder (oxjob #3033), on the public funder page (beta) and in the funder view with "fix this"
// links. Reads users-api's public GET /funders/F/data-health (walden's nightly export, CONTRACT.md §6) and falls back
// to the public API for every number it can compute, each linked to its query.
import { ref, computed, watch } from 'vue';
import { api } from '@/api';
import YearBars from '@/components/FunderView/YearBars.vue';
import BarList from '@/components/FunderView/BarList.vue';
import StatTile from '@/components/FunderView/StatTile.vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import { countOf, groupsOf, mapPool, apiQueryUrl, serpRoute, pct, fmt, fmtPct } from '@/grantCuration/publicApi';
import { getFunderDataHealth } from '@/grantCuration/usersApi';
import { shortFunderId, shortAwardId } from '@/grantCuration/ids';

defineOptions({ name: 'DataHealthPanel' });
const props = defineProps({
  // The funder view passes its context; the public funder page passes the record's id.
  ctx: { type: Object, default: null },
  funderId: { type: String, default: '' },
  curator: { type: Boolean, default: null },
});
const F = computed(() => props.ctx?.funderId?.value || shortFunderId(props.funderId));
const curator = computed(() => (props.curator === null ? !!props.ctx : props.curator));

const SOURCE_BUCKETS = {
  funder_data: "Funder's own data", funder_upload: "Funder's portal upload", researcher: 'Added by researchers',
  grant_doi: 'Grant DOIs', paper_metadata: 'Publisher and repository funding metadata', aggregator: 'Aggregators',
};
const PROVENANCE_LABELS = {
  funder_upload: "Funder's portal upload", researcher: 'Added by researchers', curation: 'Curations',
  crossref_work_funders: 'Publisher funding metadata (Crossref)', 'crossref_work.grants': 'Crossref grant metadata',
  crossref_grant: 'Crossref grant DOIs', datacite_work_funders: 'DataCite funding metadata', europepmc: 'Europe PMC',
  acknowledgement_text: 'Acknowledgement text',
};
const provenanceLabel = (p) => PROVENANCE_LABELS[p] || (/(_opendata|_api|_portal|_data)$/.test(p) ? `Funder's open data (${p})` : p);

// Field completeness: [field, label, public-API filter or null (sampled), fix target].
// Field completeness: [walden export key, label, public-API filter or null (sampled), fix target]. The keys are the
// data-health export's (walden funder_exports.FIELDS); the filters are the public API's nearest equivalent.
const FIELDS = [
  ['title', 'Title', null, 'upload'], ['description', 'Description or abstract', null, 'upload'],
  ['amount', 'Amount', 'amount:!null', 'upload'], ['currency', 'Currency', 'currency:!null', 'upload'],
  ['start_date', 'Start date', 'start_year:!null', 'upload'], ['end_date', 'End date', 'end_year:!null', 'upload'],
  ['funder_scheme', 'Scheme', 'funder_scheme:!null', 'upload'], ['funding_type', 'Funding type', 'funding_type:!null', 'upload'],
  ['lead_investigator', 'Lead investigator', 'lead_investigator.family_name:!null', 'upload'],
  ['investigator_orcid', 'Investigator ORCID', 'lead_investigator.orcid:!null', 'upload'],
  ['investigator_author', 'Investigator linked to a profile', 'lead_investigator.author.id:!null', 'grants'],
  ['institution', 'Institution', 'institution_awarded.id:!null', 'upload'], ['institution_ror', 'Institution ROR ID', 'institution_awarded.ror:!null', 'upload'],
  ['doi', 'Grant DOI', 'doi:!null', 'upload'], ['landing_page_url', 'Landing page', null, 'upload'],
];
const SAMPLED = { title: (a) => !!a.display_name, description: (a) => !!a.description, landing_page_url: (a) => !!a.landing_page_url };

const loading = ref(true);
const exportData = ref(null);
const total = ref({ count: null, url: '' });
const byStartYear = ref({ buckets: [] });
const byCreated = ref([]);
const sources = ref({ items: [] });
const completeness = ref([]);
const withOutputs = ref([]);
const worksNaming = ref({ count: null });
const worksWithNumber = ref({ count: null });
const dupFunders = ref([]);
const dupGrants = ref([]);
const dupSample = ref(0);
const sampleSize = ref(0);
const linkPct = computed(() => (worksNaming.value.count ? `${pct(worksWithNumber.value.count, worksNaming.value.count)}%` : null));
// The export writes counts as numbers ({count} in older drafts).
const countOfExport = (v) => (v === null || v === undefined ? null : (typeof v === 'object' ? v.count ?? null : v));
const unresolved = computed(() => countOfExport(exportData.value?.unresolved_numbers));
const notFitting = computed(() => countOfExport(exportData.value?.numbers_not_fitting_patterns));
const dupGrantsCount = computed(() => exportData.value?.likely_duplicates_count ?? dupGrants.value.length);
const asOf = computed(() => exportData.value?.as_of || exportData.value?.generated_at || exportData.value?.run_date || null);
const exportInfo = computed(() => (asOf.value
  ? `From our nightly export of ${new Date(asOf.value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, plus live counts from the API.`
  : 'Live counts from the OpenAlex API. Every number opens the query behind it.'));

const FIX = { upload: '/settings/funder-upload', grants: '/settings/funder-grants', formats: '/settings/funder-record', merge: '/settings/funder-record' };
const fixLink = (k) => ({ path: FIX[k] || '/settings/funder-record', query: { funder: F.value } });
const thisYear = new Date().getFullYear();

async function load() {
  if (!F.value) return;
  loading.value = true;
  const exp = await getFunderDataHealth(F.value);
  // users-api answers {available: false} until walden's export exists for this funder.
  exportData.value = exp && exp.available !== false
    && (exp.records_by_start_year || exp.by_provenance || exp.field_completeness || exp.completeness) ? exp : null;
  const base = `funder.id:${F.value}`;
  const [tot, years, prov, outYears, wn, ww] = await Promise.all([
    countOf('awards', base),
    groupsOf('awards', base, 'start_year'),
    groupsOf('awards', base, 'provenance'),
    groupsOf('awards', `${base},funded_outputs_count:>0`, 'start_year'),
    countOf('works', `funders.id:${F.value}`),
    countOf('works', `awards.funder_id:${F.value}`),
  ]);
  total.value = tot;
  worksNaming.value = wn;
  worksWithNumber.value = ww;

  const yearList = exportData.value?.records_by_start_year?.map((r) => ({ key: r.year, count: r.count })) || years.groups;
  byStartYear.value = { url: years.url, buckets: yearList.map((g) => ({ year: +g.key, count: g.count }))
    .filter((g) => g.year > thisYear - 40 && g.year <= thisYear + 1).sort((a, b) => a.year - b.year)
    .map((g) => ({ label: String(g.year), count: g.count, to: serpRoute('awards', `${base},start_year:${g.year}`) })) };
  byCreated.value = (exportData.value?.records_by_created_month || []).map((m) => ({ label: m.month, count: m.count }));

  const provList = exportData.value?.by_provenance?.map((r) => ({ key: r.provenance, count: r.count })) || prov.groups;
  sources.value = { url: prov.url, items: provList.map((g) => ({ key: g.key, name: provenanceLabel(g.key), count: g.count,
    extra: SOURCE_BUCKETS[(exportData.value?.by_provenance || []).find((r) => r.provenance === g.key)?.source] || '',
    countTo: serpRoute('awards', `${base},provenance:${g.key}`) })) };

  const exportOut = Object.fromEntries((exportData.value?.with_output_by_start_year || []).map((r) => [+r.year, r.with_output]));
  const withOut = Object.keys(exportOut).length ? exportOut : Object.fromEntries(outYears.groups.map((g) => [+g.key, g.count]));
  withOutputs.value = byStartYear.value.buckets.map((b) => {
    const p = pct(withOut[+b.label] || 0, b.count) || 0;
    return { label: b.label, count: withOut[+b.label] || 0, value: p, pct: p, display: `${p}%`,
      to: serpRoute('awards', `${base},start_year:${b.label},funded_outputs_count:>0`) };
  });
  const wnf = exportData.value?.works_naming_funder;
  if (wnf && wnf.works) {
    worksNaming.value = { ...wn, count: wnf.works };
    worksWithNumber.value = { ...ww, count: wnf.with_number };
  }

  await Promise.all([loadCompleteness(base, tot.count), loadIssues(base)]);
  loading.value = false;
}

async function loadCompleteness(base, n) {
  // The export's field_completeness is {field: share 0-1} with field_completeness_counts and records_total.
  const exp = exportData.value || {};
  const fromExport = Object.fromEntries([
    ...(exp.completeness || []).map((c) => [c.field, c]),
    ...Object.entries(exp.field_completeness || {}).filter(([, v]) => v !== null && v !== undefined).map(([field, share]) => [field, {
      field, pct: Math.round(share * 1000) / 10, count: exp.field_completeness_counts?.[field] ?? null, total: exp.records_total ?? null }]),
  ]);
  const sample = await api.get('awards', { filter: base, sort: 'start_year:desc', 'per-page': 100, select: 'display_name,description,landing_page_url' }).catch(() => null);
  const rows = sample?.results || [];
  sampleSize.value = rows.length;
  const counted = await mapPool(FIELDS, 4, async ([field, , filter]) => (filter && !fromExport[field] ? countOf('awards', `${base},${filter}`) : null));
  completeness.value = FIELDS.map(([field, label, filter, fix], i) => {
    const e = fromExport[field];
    if (e) return { field, label, count: e.count ?? null, pct: e.pct ?? pct(e.count, e.total), fix, to: null, api: '' };
    if (filter) {
      const c = counted[i];
      return { field, label, count: c?.count ?? null, pct: pct(c?.count, n), fix, to: serpRoute('awards', `${base},${filter}`), api: c?.url };
    }
    const hit = rows.filter(SAMPLED[field]).length;
    return { field, label, count: rows.length ? `${hit} of ${rows.length}` : null, pct: rows.length ? pct(hit, rows.length) : null, sampled: true, fix,
      to: null, api: apiQueryUrl('awards', { filter: base, sort: 'start_year:desc', 'per-page': 100, select: field === 'title' ? 'display_name' : field }) };
  });
}

async function loadIssues(base) {
  // Duplicate funder records: the export's list, else other records with this one's ROR ID or exact name.
  if (exportData.value?.duplicate_funder_records) {
    // A list of F urls (with duplicate_funder_records_detail), or of {id}.
    const ids = exportData.value.duplicate_funder_records.map((d) => shortFunderId(typeof d === 'string' ? d : d.id)).filter(Boolean);
    const r = ids.length ? await api.get('funders', { filter: `openalex:${ids.join('|')}`, select: 'id,display_name,awards_count,works_count' }).catch(() => null) : null;
    dupFunders.value = r?.results || exportData.value.duplicate_funder_records_detail || ids.map((id) => ({ id }));
  } else {
    const me = await api.get(`funders/${F.value}`).catch(() => null);
    const r = me ? await api.get('funders', { search: encodeURIComponent(me.display_name), 'per-page': 25, select: 'id,display_name,ids,awards_count,works_count' }).catch(() => null) : null;
    dupFunders.value = (r?.results || []).filter((f) => shortFunderId(f.id) !== F.value
      && ((me.ids?.ror && f.ids?.ror === me.ids.ror) || String(f.display_name).toLowerCase() === String(me.display_name).toLowerCase()));
  }
  // Likely duplicate grants: the export's list, else the same number twice among the most recent grants.
  if (exportData.value?.likely_duplicates) {
    const REASONS = { same_number: 'Same grant number', same_title_and_year: 'Same title and start year' };
    dupGrants.value = exportData.value.likely_duplicates.map((d, i) => ({ key: i, number: d.number || null,
      count: (d.awards || []).length || d.count, awards: d.awards || [], reason: REASONS[d.reason] || d.reason || 'Likely the same grant' }));
  } else {
    const nums = new Map();
    let fetched = 0;
    for (let page = 1; page <= 5; page += 1) {
      const r = await api.get('awards', { filter: base, sort: 'start_year:desc', 'per-page': 100, page, select: 'funder_award_id' }).catch(() => null);
      (r?.results || []).forEach((a) => nums.set(a.funder_award_id, (nums.get(a.funder_award_id) || 0) + 1));
      fetched += r?.results?.length || 0;
      if (!r?.results?.length || fetched >= (r?.meta?.count || 0)) break;
    }
    dupSample.value = fetched;
    dupGrants.value = [...nums.entries()].filter(([k, n]) => k && n > 1).map(([number, count]) => ({ key: number, number, count, awards: [] }));
  }
}
watch(F, load, { immediate: true });
</script>

<style scoped>
.fv-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #5c5c5c; line-height: 1.4; }
.grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.table-wrap { overflow-x: auto; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 6px 8px; border-bottom: 1px solid #eee; white-space: nowrap; }
.t td { padding: 5px 8px; border-bottom: 1px solid #f3f3f3; }
.t .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.bar-cell { width: 30%; min-width: 60px; }
.cbar { height: 8px; background: #f1f1ef; border-radius: 4px; overflow: hidden; }
.cbar-f { height: 100%; background: #6b8fd6; }
.sampled { color: #9a6700; margin-left: 1px; }
.fix, .fix-line a { font-size: 12px; }
.fix-line { font-size: 12px; color: #6b6b6b; margin-top: 6px; }
.issue { padding: 8px 0; border-top: 1px solid #f2f2f2; }
.issue:first-child { border-top: none; padding-top: 0; }
.issue-head { font-weight: 600; font-size: 14px; margin-bottom: 2px; }
.issue-n { font-size: 12px; background: #f0f0ee; border-radius: 10px; padding: 0 8px; color: #6b6b6b; margin-left: 4px; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.nowrap { white-space: nowrap; }
</style>
