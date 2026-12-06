<template>
  <div class="fv-tab">
    <div class="tiles mb-4">
      <stat-tile v-for="t in tiles" :key="t.label" v-bind="t" :loading="loadingCounts" />
    </div>

    <div class="grid3 mb-5">
      <div class="panel"><bar-list title="By type" :items="byType.items" :api="byType.url" :loading="loadingCounts" :csv-name="`outputs-by-type-${F}.csv`" /></div>
      <div class="panel"><bar-list title="By open access status" :items="byOa.items" :api="byOa.url" :loading="loadingCounts" :csv-name="`outputs-by-oa-${F}.csv`" /></div>
      <div class="panel"><bar-list title="By licence" :items="byLicense.items" :api="byLicense.url" :loading="loadingCounts" :csv-name="`outputs-by-licence-${F}.csv`" /></div>
    </div>

    <div class="filters mb-3">
      <v-btn-toggle v-model="view" mandatory density="compact" variant="outlined" divided @update:model-value="reload">
        <v-btn value="all" size="small" class="text-none">All</v-btn>
        <v-btn value="grant" size="small" class="text-none">With a grant</v-btn>
        <v-btn value="nogrant" size="small" class="text-none">Acknowledge you, no grant</v-btn>
        <v-btn value="tail" size="small" class="text-none">After the grant ended</v-btn>
      </v-btn-toggle>
      <v-spacer />
      <api-number :value="total" :to="serpRoute('works', filter)" :api="apiQueryUrl('works', { filter })" suffix=" outputs" />
      <csv-button :rows="csvRows" :columns="CSV_COLUMNS" :filename="`openalex-outputs-${F}-${view}.csv`" />
    </div>
    <div v-if="view === 'tail'" class="text-body-2 text-medium-emphasis mb-2">
      Outputs published after the end of the grant they name: the 3–5 year tail. Checked on the {{ PER_PAGE }} newest outputs with a grant.
    </div>

    <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
    <div v-else class="table-wrap">
      <table class="t">
        <thead><tr><th>Output</th><th>Year</th><th>Type</th><th>Open access</th><th>Licence</th><th>Your grants</th><th>How we found the link</th></tr></thead>
        <tbody>
          <tr v-for="w in shownWorks" :key="w.id">
            <td class="c-title">
              <router-link :to="`/works/${shortWorkId(w.id)}`" class="w-title">{{ w.display_name || shortWorkId(w.id) }}</router-link>
              <div class="text-caption text-medium-emphasis">{{ w.primary_location?.source?.display_name || '' }}</div>
            </td>
            <td>{{ w.publication_year }}</td>
            <td class="nowrap">{{ workType(w.type) }}</td>
            <td class="nowrap">{{ w.open_access?.oa_status || '—' }}</td>
            <td class="nowrap">{{ w.best_oa_location?.license || w.primary_location?.license || '—' }}</td>
            <td>
              <span v-for="a in ourAwards(w)" :key="a.id" class="mr-1">
                <router-link :to="`/awards/${shortAwardId(a.id)}`" class="mono">{{ a.funder_award_id }}</router-link><span v-if="isTail(w, a)" class="tail-chip">after end</span>
              </span>
              <span v-if="!ourAwards(w).length" class="text-medium-emphasis">none</span>
            </td>
            <td class="nowrap">
              <template v-if="sources[shortWorkId(w.id)]">{{ sources[shortWorkId(w.id)] }}</template>
              <a v-else href="#" class="text-caption" @click.prevent="loadSource(w)">{{ loadingSource === w.id ? 'Looking…' : 'Show' }}</a>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!shownWorks.length" class="pa-4 text-body-2 text-medium-emphasis">Nothing here.</div>
    </div>
    <div v-if="view !== 'tail' && total > PER_PAGE" class="d-flex justify-center align-center ga-3 mt-3">
      <v-btn size="small" variant="text" :disabled="page <= 1" @click="page--; load()">Previous</v-btn>
      <span class="text-body-2">Page {{ page }} of {{ Math.ceil(total / PER_PAGE).toLocaleString() }}</span>
      <v-btn size="small" variant="text" :disabled="page * PER_PAGE >= total" @click="page++; load()">Next</v-btn>
    </div>
    <div class="text-caption text-medium-emphasis mt-2">
      "How we found the link" is private to you; the public API doesn't show it.
    </div>
  </div>
</template>

<script setup>
// Funder view › Outputs (oxjob #3033): every work naming the funder, by type, year, OA status and licence; how each
// link was found (users-api GET /funders/F/link-sources, from walden's export; private); outputs after the grant
// ended; works that acknowledge the funder without a grant.
import { ref, computed, watch } from 'vue';
import { api } from '@/api';
import StatTile from '@/components/FunderView/StatTile.vue';
import BarList from '@/components/FunderView/BarList.vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';
import { countOf, groupsOf, apiQueryUrl, serpRoute, pct, fmtPct } from '@/grantCuration/publicApi';
import { getLinkSources } from '@/grantCuration/usersApi';
import { shortWorkId, shortAwardId, shortFunderId } from '@/grantCuration/ids';
import { workType } from '@/views/Settings/grantFormat';

defineOptions({ name: 'OutputsTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const F = computed(() => props.ctx.funderId.value);
const PER_PAGE = 50;
const SELECT = 'id,display_name,publication_year,publication_date,type,open_access,best_oa_location,primary_location,awards';
// walden's link sources (work_funding_links.source); unknown ones show as written.
const SOURCE_LABELS = {
  funder_data: 'Your data', funder_upload: 'Your upload', funder_curation: 'Added by you', curation: 'A curation',
  publisher_metadata: 'Publisher metadata', crossref: 'Publisher metadata', crossref_work_funders: 'Publisher metadata',
  'crossref_work.grants': 'Grant DOI', datacite_work_funders: 'DataCite metadata', europepmc_work_funders: 'Europe PMC',
  pubmed_work_funders: 'PubMed', acknowledgement_text: 'Acknowledgement text', europe_pmc: 'Europe PMC',
  researcher: 'Confirmed by researcher',
};
const sourceLabel = (s) => (s ? SOURCE_LABELS[s] || s.replace(/_/g, ' ') : '—');

const view = ref('all');
const page = ref(1);
const works = ref([]);
const total = ref(null);
const loading = ref(false);
const loadingCounts = ref(true);
const counts = ref({});
const byType = ref({ items: [] });
const byOa = ref({ items: [] });
const byLicense = ref({ items: [] });
const sources = ref({});
const awardEnds = ref({});

const filter = computed(() => {
  const base = `funders.id:${F.value}`;
  if (view.value === 'grant' || view.value === 'tail') return `awards.funder_id:${F.value}`;
  if (view.value === 'nogrant') return `${base},awards.funder_id:!${F.value}`;
  return base;
});

const tiles = computed(() => {
  const c = (k) => counts.value[k] || {};
  const n = (k) => c(k).count;
  return [
    { label: 'Outputs naming you', value: n('all'), api: c('all').url, to: serpRoute('works', `funders.id:${F.value}`) },
    { label: 'With one of your grants', value: n('grant'), api: c('grant').url, to: serpRoute('works', `awards.funder_id:${F.value}`), sub: `${fmtPct(pct(n('grant'), n('all')))}` },
    { label: 'Naming you, no grant', value: n('nogrant'), api: c('nogrant').url, to: serpRoute('works', `funders.id:${F.value},awards.funder_id:!${F.value}`), sub: `${fmtPct(pct(n('nogrant'), n('all')))}` },
    { label: 'Datasets and software', value: n('data'), api: c('data').url, to: serpRoute('works', `funders.id:${F.value},type:dataset|software`) },
  ];
});

const ourAwards = (w) => (w.awards || []).filter((a) => shortFunderId(a.funder_id) === F.value);
const isTail = (w, a) => {
  const end = awardEnds.value[shortAwardId(a.id)];
  return !!end && (w.publication_date || String(w.publication_year)) > end;
};
const shownWorks = computed(() => (view.value === 'tail' ? works.value.filter((w) => ourAwards(w).some((a) => isTail(w, a))) : works.value));

async function loadCounts() {
  loadingCounts.value = true;
  const qs = {
    all: `funders.id:${F.value}`, grant: `awards.funder_id:${F.value}`, nogrant: `funders.id:${F.value},awards.funder_id:!${F.value}`,
    data: `funders.id:${F.value},type:dataset|software`,
  };
  const res = await Promise.all(Object.values(qs).map((f) => countOf('works', f)));
  counts.value = Object.fromEntries(Object.keys(qs).map((k, i) => [k, res[i]]));
  const [t, o, l] = await Promise.all([
    groupsOf('works', `funders.id:${F.value}`, 'type'),
    groupsOf('works', `funders.id:${F.value}`, 'open_access.oa_status'),
    groupsOf('works', `funders.id:${F.value}`, 'best_oa_location.license'),
  ]);
  const items = (g, key) => g.groups.map((x) => ({ key: x.key, name: x.name || 'none', count: x.count,
    countTo: serpRoute('works', `funders.id:${F.value},${key}:${String(x.key).split('/').pop()}`) }));
  byType.value = { url: t.url, items: items(t, 'type') };
  byOa.value = { url: o.url, items: items(o, 'open_access.oa_status') };
  byLicense.value = { url: l.url, items: items(l, 'best_oa_location.license') };
  loadingCounts.value = false;
}

async function load() {
  if (!F.value) return;
  loading.value = true;
  try {
    const resp = await api.get('works', { filter: filter.value, sort: 'publication_date:desc', 'per-page': PER_PAGE, page: view.value === 'tail' ? 1 : page.value, select: SELECT });
    works.value = resp?.results || [];
    total.value = resp?.meta?.count ?? 0;
  } catch {
    works.value = [];
  } finally {
    loading.value = false;
  }
  loadEnds();
}
function reload() { page.value = 1; load(); }

async function loadEnds() {
  const ids = [...new Set(works.value.flatMap((w) => ourAwards(w).map((a) => shortAwardId(a.id))))].filter((id) => !(id in awardEnds.value)).slice(0, 100);
  if (!ids.length) return;
  const next = { ...awardEnds.value };
  for (let i = 0; i < ids.length; i += 50) {
    const r = await api.get('awards', { filter: `id:${ids.slice(i, i + 50).join('|')}`, 'per-page': 50, select: 'id,end_date,end_year' }).catch(() => null);
    (r?.results || []).forEach((a) => { next[shortAwardId(a.id)] = a.end_date || (a.end_year ? `${a.end_year}-12-31` : null); });
  }
  ids.forEach((id) => { if (!(id in next)) next[id] = null; });
  awardEnds.value = next;
}

// How a work's links to this funder were found: one users-api read per work, on request (walden's private export).
const loadingSource = ref(null);
async function loadSource(w) {
  loadingSource.value = w.id;
  const key = shortWorkId(w.id);
  try {
    const r = await getLinkSources(F.value, { work: key });
    const labels = [...new Set((r?.results || []).map((x) => sourceLabel(x.source)))];
    sources.value = { ...sources.value, [key]: labels.length ? labels.join(', ') : (r?.available === false ? 'Not exported yet' : '—') };
  } catch {
    sources.value = { ...sources.value, [key]: '—' };
  } finally {
    loadingSource.value = null;
  }
}

const CSV_COLUMNS = [
  { key: 'id', label: 'openalex_id' }, { key: 'display_name', label: 'title' }, { key: 'publication_year', label: 'year' },
  { key: 'type', label: 'type' }, { key: 'open_access.oa_status', label: 'oa_status' }, { key: 'best_oa_location.license', label: 'licence' },
  { key: 'grants', label: 'your_grants' }, { key: 'source', label: 'how_found' },
];
const csvRows = computed(() => shownWorks.value.map((w) => ({ ...w, grants: ourAwards(w).map((a) => a.funder_award_id).join('; '),
  source: sources.value[shortWorkId(w.id)] || '' })));

watch(F, () => { loadCounts(); reload(); }, { immediate: true });
</script>

<style scoped>
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.table-wrap { overflow-x: auto; border: 1px solid #e5e5e5; border-radius: 8px; background: #fff; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 8px 10px; border-bottom: 1px solid #eee; white-space: nowrap; }
.t td { padding: 8px 10px; border-bottom: 1px solid #f2f2f2; vertical-align: top; }
.c-title { min-width: 260px; max-width: 420px; }
.w-title { color: inherit; font-weight: 500; text-decoration: none; }
.w-title:hover { text-decoration: underline; }
.nowrap { white-space: nowrap; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.tail-chip { font-size: 10px; color: #7a5c00; background: #fff4d6; border-radius: 3px; padding: 0 4px; margin-left: 3px; }
</style>
