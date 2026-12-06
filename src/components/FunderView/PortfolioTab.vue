<template>
  <div class="fv-tab">
    <div class="filters mb-3">
      <v-text-field v-model="q" variant="outlined" density="compact" hide-details clearable prepend-inner-icon="mdi-magnify"
                    placeholder="Full grant number, or title words" class="f-q" @keyup.enter="reload" @click:clear="q = ''; reload()" />
      <v-select v-model="flag" :items="FLAGS" item-title="title" item-value="value" variant="outlined" density="compact" hide-details
                label="Show" class="f-sel" @update:model-value="reload" />
      <v-select v-model="sort" :items="SORTS" item-title="title" item-value="value" variant="outlined" density="compact" hide-details
                label="Sort" class="f-sel" @update:model-value="reload" />
      <v-spacer />
      <api-number :value="total" :to="serpRoute('awards', filter)" :api="apiQueryUrl('awards', { filter, sort })" suffix=" grants" />
      <v-btn size="x-small" variant="text" prepend-icon="mdi-download" class="text-none" :loading="exporting" @click="exportAll">CSV</v-btn>
    </div>

    <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
    <div v-else class="table-wrap">
      <table class="t">
        <thead><tr><th>Grant</th><th>Lead investigator</th><th>Institution</th><th>Scheme</th><th>Dates</th><th class="num">Amount</th><th class="num">Outputs</th><th>Last reviewed</th></tr></thead>
        <tbody>
          <tr v-for="g in rows" :key="g.id">
            <td class="c-grant">
              <router-link :to="`/awards/${shortAwardId(g.id)}`" class="g-title">{{ g.display_name || '(no title)' }}</router-link>
              <div class="text-caption text-medium-emphasis mono">{{ g.funder_award_id }}</div>
              <div class="chips">
                <v-chip v-for="f in g.flags" :key="f" size="x-small" color="warning" variant="tonal">{{ f }}</v-chip>
              </div>
            </td>
            <td>
              <router-link v-if="g.leadAuthor" :to="`/authors/${g.leadAuthor}`">{{ g.lead }}</router-link>
              <span v-else>{{ g.lead || '—' }}</span>
            </td>
            <td>{{ g.institution || '—' }}</td>
            <td>{{ g.funder_scheme || '—' }}</td>
            <td class="nowrap">{{ grantDates(g) || '—' }}</td>
            <td class="num nowrap">{{ grantAmount(g) || '—' }}</td>
            <td class="num">
              <router-link v-if="g.funded_outputs_count" :to="serpRoute('works', `awards.id:${shortAwardId(g.id)}`)">{{ g.funded_outputs_count }}</router-link>
              <span v-else class="text-medium-emphasis">0</span>
            </td>
            <td class="nowrap">{{ g.lastReviewed || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="!rows.length" class="pa-4 text-body-2 text-medium-emphasis">No grants match.</div>
    </div>
    <div v-if="total > PER_PAGE" class="d-flex justify-center align-center ga-3 mt-3">
      <v-btn size="small" variant="text" :disabled="page <= 1" @click="page--; load()">Previous</v-btn>
      <span class="text-body-2">Page {{ page }} of {{ Math.ceil(total / PER_PAGE).toLocaleString() }}</span>
      <v-btn size="small" variant="text" :disabled="page * PER_PAGE >= total" @click="page++; load()">Next</v-btn>
    </div>
  </div>
</template>

<script setup>
// Funder view › Grants (oxjob #3033): the portfolio table. Flags: no outputs two or more years after the start, the
// same number on two records (likely duplicates), lead investigator not linked to a profile. Last reviewed comes from
// researcher reporting (GET /funders/F/reporting by_award).
import { ref, computed, watch } from 'vue';
import { api } from '@/api';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import { apiQueryUrl, serpRoute, listOf } from '@/grantCuration/publicApi';
import { getFunderReporting } from '@/grantCuration/usersApi';
import { shortAwardId, shortAuthorId } from '@/grantCuration/ids';
import { grantDates, grantAmount } from '@/views/Settings/grantFormat';
import { exportArrayToCsv } from '@/utils/csvExport';

defineOptions({ name: 'PortfolioTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const F = computed(() => props.ctx.funderId.value);
const PER_PAGE = 50;
const FLAGS = [
  { title: 'All grants', value: '' },
  { title: 'No outputs yet', value: 'funded_outputs_count:0' },
  { title: 'Lead not linked to a profile', value: 'lead_investigator.author.id:null' },
  { title: 'Started in the last 5 years', value: `start_year:>${new Date().getFullYear() - 6}` },
];
const SORTS = [
  { title: 'Newest first', value: 'start_year:desc' },
  { title: 'Most outputs', value: 'funded_outputs_count:desc' },
  { title: 'Largest amount', value: 'amount_usd:desc' },
];
const SELECT = 'id,display_name,funder_award_id,funder_scheme,start_date,end_date,start_year,end_year,amount,currency,funded_outputs_count,lead_investigator';

const q = ref('');
const flag = ref('');
const sort = ref('start_year:desc');
const page = ref(1);
const awards = ref([]);
const total = ref(null);
const loading = ref(false);
const exporting = ref(false);
const reviewed = ref({});

const filter = computed(() => [`funder.id:${F.value}`, flag.value].filter(Boolean).join(','));
const thisYear = new Date().getFullYear();

function decorate(list) {
  const nums = new Map();
  list.forEach((g) => nums.set(g.funder_award_id, (nums.get(g.funder_award_id) || 0) + 1));
  return list.map((g) => {
    const flags = [];
    if (!g.funded_outputs_count && g.start_year && g.start_year <= thisYear - 2) flags.push('No outputs 2+ years in');
    if (nums.get(g.funder_award_id) > 1) flags.push('Possible duplicate');
    const li = g.lead_investigator || {};
    const lead = [li.given_name, li.family_name].filter(Boolean).join(' ');
    if (lead && !li.author?.id) flags.push('Lead not linked');
    return { ...g, flags, lead, leadAuthor: shortAuthorId(li.author?.id),
      institution: li.institutions?.[0]?.display_name || li.affiliation?.name || '', lastReviewed: reviewed.value[shortAwardId(g.id)] || '' };
  });
}
const rows = computed(() => decorate(awards.value));

async function load() {
  if (!F.value) return;
  loading.value = true;
  try {
    const params = { filter: filter.value, sort: sort.value, 'per-page': PER_PAGE, page: page.value, select: SELECT };
    const text = q.value?.trim();
    // The award search doesn't index grant numbers: a number (digits, no spaces) is looked up exactly.
    if (text && /\d/.test(text) && !/\s/.test(text)) params.filter += `,funder_award_id:${encodeURIComponent(text)}`;
    else if (text) { params.search = encodeURIComponent(text); delete params.sort; }
    const resp = await api.get('awards', params);
    awards.value = resp?.results || [];
    total.value = resp?.meta?.count ?? 0;
  } catch {
    awards.value = [];
  } finally {
    loading.value = false;
  }
}
function reload() { page.value = 1; load(); }

async function loadReviewed() {
  try {
    const r = await getFunderReporting(F.value);
    reviewed.value = Object.fromEntries((r?.by_award || []).filter((b) => b.last_reviewed || b.reviewed_this_year)
      .map((b) => [shortAwardId(b.award), b.last_reviewed || 'This year']));
  } catch {
    reviewed.value = {};
  }
}

async function exportAll() {
  exporting.value = true;
  try {
    const { results } = await listOf('awards', { filter: filter.value, sort: sort.value, select: SELECT }, { max: 2000 });
    exportArrayToCsv(decorate(results), [
      { key: 'id', label: 'openalex_id' }, { key: 'funder_award_id', label: 'grant_number' }, { key: 'display_name', label: 'title' },
      { key: 'lead', label: 'lead_investigator' }, { key: 'leadAuthor', label: 'lead_author_id' }, { key: 'institution', label: 'institution' },
      { key: 'funder_scheme', label: 'scheme' }, { key: 'start_date', label: 'start_date' }, { key: 'end_date', label: 'end_date' },
      { key: 'amount', label: 'amount' }, { key: 'currency', label: 'currency' }, { key: 'funded_outputs_count', label: 'outputs' },
      { key: 'lastReviewed', label: 'last_reviewed' }, { key: 'flags', label: 'flags', transform: (v) => (v || []).join('; ') },
    ], `openalex-portfolio-${F.value}.csv`);
  } finally {
    exporting.value = false;
  }
}
watch(F, () => { reload(); loadReviewed(); }, { immediate: true });
</script>

<style scoped>
.filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.f-q { flex: 2 1 240px; }
.f-sel { flex: 1 1 180px; max-width: 240px; }
.table-wrap { overflow-x: auto; border: 1px solid #e5e5e5; border-radius: 8px; background: #fff; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 8px 10px; border-bottom: 1px solid #eee; white-space: nowrap; }
.t td { padding: 8px 10px; border-bottom: 1px solid #f2f2f2; vertical-align: top; }
.t .num { text-align: right; }
.c-grant { min-width: 240px; max-width: 360px; }
.g-title { color: inherit; font-weight: 500; text-decoration: none; }
.g-title:hover { text-decoration: underline; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.nowrap { white-space: nowrap; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
</style>
