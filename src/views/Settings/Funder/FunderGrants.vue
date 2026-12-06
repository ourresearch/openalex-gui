<template>
  <div>
    <funder-page-header :ctx="ctx" title="Grants">
      Every grant on your record. Edit a grant's facts (amounts included), release one that isn't yours, merge
      duplicates, or claim grants we filed under another funder. The latest edit wins and applies the next night.
    </funder-page-header>

    <template v-if="ctx.funderId.value">
      <v-tabs v-model="tab" density="compact" class="mb-4">
        <v-tab value="mine" class="text-none">Your grants <span class="ml-1 text-medium-emphasis">{{ fmt(total) }}</span></v-tab>
        <v-tab value="claim" class="text-none">Claim grants</v-tab>
      </v-tabs>

      <!-- Your grants -->
      <div v-if="tab === 'mine'">
        <div class="filters">
          <v-text-field v-model="q" variant="outlined" density="compact" hide-details clearable prepend-inner-icon="mdi-magnify"
                        placeholder="Full grant number, or title words" class="f-q" @keyup.enter="reload" @click:clear="q = ''; reload()" />
          <v-select v-model="flag" :items="FLAGS" item-title="title" item-value="value" variant="outlined" density="compact" hide-details
                    label="Show" class="f-sel" @update:model-value="reload" />
          <v-text-field v-model="yearFrom" variant="outlined" density="compact" hide-details label="Start year from" type="number" class="f-year"
                        @keyup.enter="reload" @blur="reload" />
          <v-text-field v-model="yearTo" variant="outlined" density="compact" hide-details label="to" type="number" class="f-year"
                        @keyup.enter="reload" @blur="reload" />
          <v-spacer />
          <api-number :value="total" :to="serpRoute('awards', filter)" :api="apiQueryUrl('awards', { filter })" suffix=" grants" />
          <csv-button :rows="csvRows" :columns="CSV_COLUMNS" :filename="`openalex-grants-${ctx.funderId.value}.csv`" />
        </div>

        <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
        <v-card v-else-if="!grants.length" variant="outlined" class="rounded-o pa-5">No grants match.</v-card>
        <div v-else class="table-wrap">
          <table class="grants-table">
            <thead>
              <tr>
                <th>Grant</th><th>Lead investigator</th><th>Scheme</th><th>Dates</th><th class="num">Amount</th><th class="num">Outputs</th><th />
              </tr>
            </thead>
            <tbody>
              <template v-for="g in grants" :key="g.id">
                <tr :class="{ 'row-pending': stateOf(g).released }">
                  <td class="c-grant">
                    <router-link :to="`/awards/${shortAwardId(g.id)}`" class="g-title">{{ g.display_name || '(no title)' }}</router-link>
                    <div class="text-caption text-medium-emphasis mono">{{ g.funder_award_id }}</div>
                    <div class="chips">
                      <v-chip v-if="dupNumbers.has(g.funder_award_id)" size="x-small" color="warning" variant="tonal">Possible duplicate</v-chip>
                      <v-chip v-if="stateOf(g).released" size="x-small" color="error" variant="tonal">Released · applies tonight</v-chip>
                      <v-chip v-if="stateOf(g).mergeInto" size="x-small" color="warning" variant="tonal">Merging into {{ shortAwardId(stateOf(g).mergeInto) }}</v-chip>
                      <v-chip v-if="stateOf(g).facts.length" size="x-small" color="primary" variant="tonal">
                        Edited: {{ stateOf(g).facts.join(', ') }} · applies tonight
                      </v-chip>
                    </div>
                  </td>
                  <td>
                    <router-link v-if="g.lead_investigator?.author?.id" :to="`/authors/${shortAuthorId(g.lead_investigator.author.id)}`">{{ leadName(g) }}</router-link>
                    <span v-else>{{ leadName(g) || '—' }}<v-chip v-if="leadName(g)" size="x-small" variant="outlined" class="ml-1">not linked</v-chip></span>
                    <div class="text-caption text-medium-emphasis">{{ institution(g) }}</div>
                  </td>
                  <td>{{ g.funder_scheme || '—' }}</td>
                  <td class="nowrap">{{ grantDates(g) || '—' }}</td>
                  <td class="num nowrap">{{ grantAmount(g) || '—' }}</td>
                  <td class="num">
                    <router-link v-if="g.funded_outputs_count" :to="serpRoute('works', `awards.id:${shortAwardId(g.id)}`)">{{ g.funded_outputs_count }}</router-link>
                    <span v-else class="text-medium-emphasis">0</span>
                  </td>
                  <td class="c-actions">
                    <v-menu location="bottom end">
                      <template #activator="{ props: mp }">
                        <v-btn v-bind="mp" icon="mdi-dots-horizontal" size="small" variant="text" :aria-label="`Actions for ${g.funder_award_id}`" />
                      </template>
                      <v-list density="compact">
                        <v-list-item prepend-icon="mdi-pencil-outline" title="Edit facts" @click="editing = editing === g.id ? null : g.id" />
                        <v-list-item prepend-icon="mdi-call-merge" title="Merge with a duplicate" @click="openMerge(g)" />
                        <v-list-item v-if="!stateOf(g).released" prepend-icon="mdi-export" title="Release: not ours" @click="release(g)" />
                        <v-list-item v-else prepend-icon="mdi-undo" title="Undo release" @click="undoRelease(g)" />
                      </v-list>
                    </v-menu>
                  </td>
                </tr>
                <tr v-if="editing === g.id" class="edit-row">
                  <td colspan="7">
                    <grant-facts-editor :award="g" :pending="pendingFacts(g)" allow-lead @saved="editing = null; loadRows()" @cancel="editing = null" />
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <div v-if="grants.length < total" class="d-flex justify-center align-center ga-3 mt-3">
          <v-btn size="small" variant="text" :disabled="page <= 1" @click="page--; load()">Previous</v-btn>
          <span class="text-body-2">Page {{ page }} of {{ Math.ceil(total / PER_PAGE) }}</span>
          <v-btn size="small" variant="text" :disabled="page * PER_PAGE >= total" @click="page++; load()">Next</v-btn>
        </div>
      </div>

      <!-- Claim grants -->
      <div v-else>
        <v-card variant="outlined" class="rounded-o pa-4 mb-4 bg-white">
          <div class="font-weight-bold mb-1">Suggested claims</div>
          <div class="text-body-2 text-medium-emphasis mb-3">
            Grants we hold under another funder, or numbers we couldn't resolve, that fit your grant-number formats or name
            variants. Claiming moves the grant to you the next night; the other funder sees the claim in their inbox.
          </div>
          <div v-if="inboxLoading" class="py-2"><v-skeleton-loader type="text@3" /></div>
          <div v-else-if="!suggested.length" class="text-body-2 text-medium-emphasis">
            No suggestions yet. Add your <router-link to="/settings/funder-record">grant-number formats</router-link> so we can find them.
          </div>
          <div v-for="s in suggested" :key="s.award" class="claim-row">
            <div class="flex-grow-1 min-w-0">
              <router-link :to="`/awards/${shortAwardId(s.award)}`" class="font-weight-medium">{{ s.title || s.number }}</router-link>
              <div class="text-caption text-medium-emphasis">
                <span class="mono">{{ s.number }}</span> · {{ s.currentFunder ? `now under ${s.currentFunderName || shortFunderId(s.currentFunder)}` : 'no funder yet' }}
                <span v-if="s.reason"> · {{ s.reason }}</span>
              </div>
            </div>
            <v-chip v-if="claimed(s.award)" size="small" color="success" variant="outlined">Claimed · applies tonight</v-chip>
            <v-btn v-else size="small" variant="flat" color="primary" :loading="busy === s.award" @click="claim(s.award)">Claim</v-btn>
          </div>
          <div v-if="unresolved.length" class="mt-3 text-body-2">
            <div class="font-weight-medium">Unresolved numbers that mention you</div>
            <div v-for="u in unresolved" :key="u.number" class="text-medium-emphasis">
              <span class="mono">{{ u.number }}</span> · in {{ u.works }} {{ u.works === 1 ? 'work' : 'works' }}
              <router-link v-if="u.exampleWork" :to="`/works/${String(u.exampleWork).split('/').pop()}`" class="ml-1">example</router-link>
            </div>
          </div>
          <div v-if="inbox && inbox.walden_exports_available === false" class="text-caption text-medium-emphasis mt-2">
            Suggestions come from our nightly export, which hasn't run for you yet.
          </div>
        </v-card>

        <v-card variant="outlined" class="rounded-o pa-4 bg-white">
          <div class="font-weight-bold mb-1">Search all grants by number</div>
          <div class="text-body-2 text-medium-emphasis mb-3">Find one of your grants that we filed under another funder.</div>
          <award-search :fixed-funder="ctx.funderId.value" exclude-funder>
            <template #default="{ award }">
              <v-chip v-if="claimed(award.id)" size="small" color="success" variant="outlined">Claimed · applies tonight</v-chip>
              <v-btn v-else size="small" variant="flat" color="primary" :loading="busy === award.id" @click="claim(award.id)">Claim</v-btn>
            </template>
          </award-search>
        </v-card>
      </div>
    </template>

    <!-- Merge -->
    <v-dialog v-model="merge.open" max-width="640">
      <v-card class="pa-2">
        <v-card-title class="text-subtitle-1 font-weight-bold">Merge {{ merge.grant?.funder_award_id }} with a duplicate</v-card-title>
        <v-card-text class="text-body-2">
          <p class="mb-3">Find the record to keep. This grant's links and facts fold into it, and this record goes away.</p>
          <award-search :fixed-funder="ctx.funderId.value">
            <template #default="{ award }">
              <v-chip v-if="shortAwardId(award.id) === shortAwardId(merge.grant?.id)" size="small" variant="outlined">This grant</v-chip>
              <v-btn v-else size="small" variant="flat" color="primary" :loading="busy === 'merge'" @click="doMerge(award)">Keep this one</v-btn>
            </template>
          </award-search>
        </v-card-text>
        <v-card-actions><v-spacer /><v-btn variant="text" @click="merge.open = false">Cancel</v-btn></v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
// Funder portal › Grants (oxjob #3033). Reads the funder's grants from the public API; writes users-api curations on
// {entity:'awards', entity_id:G}: fact fields (replace), funder (replace: our F to claim, "" to release), merge_into.
import { ref, reactive, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import { useHead } from '@unhead/vue';
import { api } from '@/api';
import FunderPageHeader from '@/components/FunderView/FunderPageHeader.vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';
import AwardSearch from '@/components/Grants/AwardSearch.vue';
import GrantFactsEditor from '@/components/Grants/GrantFactsEditor.vue';
import { useFunderContext } from '@/grantCuration/useFunderContext';
import { listCurations, postCuration, getFunderInbox, errorMessage } from '@/grantCuration/usersApi';
import { openChangesBySlot } from '@/grantCuration/curationState';
import { suggestion, unresolvedNumber } from '@/grantCuration/inboxItems';
import { apiQueryUrl, serpRoute, fmt } from '@/grantCuration/publicApi';
import { shortAwardId, shortAuthorId, shortFunderId, fullId } from '@/grantCuration/ids';
import { grantDates, grantAmount } from '@/views/Settings/grantFormat';

defineOptions({ name: 'FunderGrants' });
useHead({ title: 'Grants' });

const store = useStore();
const route = useRoute();
const router = useRouter();
const ctx = useFunderContext();
const PER_PAGE = 25;
const FLAGS = [
  { title: 'All grants', value: '' },
  { title: 'No outputs yet', value: 'funded_outputs_count:0' },
  { title: 'Lead investigator not linked', value: 'lead_investigator.author.id:null' },
  { title: 'No amount', value: 'amount:null' },
];
const SELECT = 'id,display_name,funder,funder_award_id,funder_scheme,funding_type,description,start_date,end_date,start_year,end_year,amount,currency,funded_outputs_count,lead_investigator,landing_page_url';

const tab = ref(route.query.tab === 'claim' ? 'claim' : 'mine');
watch(tab, (t) => router.replace({ query: { ...route.query, tab: t === 'mine' ? undefined : t } }));
const q = ref('');
const flag = ref('');
const yearFrom = ref('');
const yearTo = ref('');
const page = ref(1);
const grants = ref([]);
const total = ref(null);
const loading = ref(false);
const editing = ref(null);
const busy = ref(null);
const rows = ref([]);

const filter = computed(() => {
  const f = [`funder.id:${ctx.funderId.value}`];
  if (flag.value) f.push(flag.value);
  if (yearFrom.value && yearTo.value) f.push(`start_year:${yearFrom.value}-${yearTo.value}`);
  else if (yearFrom.value) f.push(`start_year:>${+yearFrom.value - 1}`);
  else if (yearTo.value) f.push(`start_year:<${+yearTo.value + 1}`);
  return f.join(',');
});

async function load() {
  if (!ctx.funderId.value) return;
  loading.value = true;
  try {
    const params = { filter: filter.value, 'per-page': PER_PAGE, page: page.value, select: SELECT, sort: 'start_year:desc' };
    const text = q.value?.trim();
    // The award search doesn't index grant numbers: a number (digits, no spaces) is looked up exactly.
    if (text && /\d/.test(text) && !/\s/.test(text)) params.filter += `,funder_award_id:${encodeURIComponent(text)}`;
    else if (text) { params.search = encodeURIComponent(text); delete params.sort; }
    const resp = await api.get('awards', params);
    grants.value = resp?.results || [];
    total.value = resp?.meta?.count ?? 0;
  } catch (e) {
    grants.value = [];
    store.commit('snackbar', "Couldn't load grants. Please try again.");
  } finally {
    loading.value = false;
  }
}
function reload() { page.value = 1; load(); }

// Same number twice on one page: likely duplicate records (e.g. "205212" and "205212/Z/16/Z" show as separate grants).
const dupNumbers = computed(() => {
  const seen = new Map();
  grants.value.forEach((g) => seen.set(g.funder_award_id, (seen.get(g.funder_award_id) || 0) + 1));
  return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k));
});
const leadName = (g) => [g.lead_investigator?.given_name, g.lead_investigator?.family_name].filter(Boolean).join(' ');
const institution = (g) => g.lead_investigator?.institutions?.[0]?.display_name || g.lead_investigator?.affiliation?.name || '';

// --- the org's award curations: pending releases, claims, merges and fact edits ---
async function loadRows() {
  try {
    rows.value = (await listCurations({ entity: 'awards' })).filter((r) => r.entity === 'awards');
  } catch (e) {
    console.warn('funder grants: rows failed', e);
  }
}
const open = computed(() => openChangesBySlot(rows.value, { entity: 'awards' }));
function stateOf(g) {
  const id = fullId(shortAwardId(g.id));
  const out = { released: false, mergeInto: null, facts: [] };
  Object.values(open.value).forEach((c) => {
    if (c.row.entity_id !== id) return;
    // users-api stores a release ("not ours") as the text 'null'.
    if (c.row.property === 'funder') out.released = !c.value || c.value === 'null';
    else if (c.row.property === 'merge_into') out.mergeInto = c.value;
    else out.facts.push(c.row.property.replace(/_/g, ' '));
  });
  return out;
}
function pendingFacts(g) {
  const id = fullId(shortAwardId(g.id));
  const out = {};
  Object.values(open.value).forEach((c) => {
    if (c.row.entity_id === id && !['funder', 'merge_into'].includes(c.row.property)) out[c.row.property] = c.value;
  });
  return out;
}
const claimed = (gid) => Object.values(open.value).some((c) => c.row.entity_id === fullId(shortAwardId(gid))
  && c.row.property === 'funder' && c.value === ctx.funderFull.value);

async function write(item, done) {
  try {
    await postCuration(item);
    store.commit('snackbar', done);
    await loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  }
}

async function release(g) {
  if (!window.confirm(`Release ${g.funder_award_id}? It leaves your record the next night, with no funder until someone claims it.`)) return;
  await write({ entity: 'awards', entity_id: fullId(shortAwardId(g.id)), property: 'funder', action: 'replace', value: '' },
    'Released. Applies tonight.');
}
async function undoRelease(g) {
  await write({ entity: 'awards', entity_id: fullId(shortAwardId(g.id)), property: 'funder', action: 'replace', value: ctx.funderFull.value },
    'Undone: it stays yours.');
}
async function claim(gid) {
  busy.value = gid;
  await write({ entity: 'awards', entity_id: fullId(shortAwardId(gid)), property: 'funder', action: 'replace', value: ctx.funderFull.value },
    'Claimed. It moves to you tonight.');
  busy.value = null;
}

const merge = reactive({ open: false, grant: null });
function openMerge(g) { Object.assign(merge, { open: true, grant: g }); }
async function doMerge(keep) {
  busy.value = 'merge';
  await write({ entity: 'awards', entity_id: fullId(shortAwardId(merge.grant.id)), property: 'merge_into', action: 'replace', value: fullId(shortAwardId(keep.id)) },
    `Merge saved: ${merge.grant.funder_award_id} into ${keep.funder_award_id}. Applies tonight.`);
  busy.value = null;
  merge.open = false;
}

// --- claim suggestions (users-api inbox, from walden's nightly export) ---
const inbox = ref(null);
const inboxLoading = ref(false);
async function loadInbox() {
  if (!ctx.funderId.value) return;
  inboxLoading.value = true;
  try {
    inbox.value = await getFunderInbox(ctx.funderId.value);
  } catch (e) {
    inbox.value = null;
  } finally {
    inboxLoading.value = false;
  }
}
const suggested = computed(() => (inbox.value?.suggested_claims || []).map(suggestion).filter((s) => s.award));
const unresolved = computed(() => [
  ...(inbox.value?.unresolved_numbers || []).map(unresolvedNumber),
  ...(inbox.value?.suggested_claims || []).filter((s) => !s.award).map((s) => unresolvedNumber({ number: s.number, works_count: s.works_count })),
]);

const CSV_COLUMNS = [
  { key: 'id', label: 'openalex_id' }, { key: 'funder_award_id', label: 'grant_number' }, { key: 'display_name', label: 'title' },
  { key: 'lead', label: 'lead_investigator' }, { key: 'lead_author', label: 'lead_investigator_author_id' }, { key: 'institution', label: 'institution' },
  { key: 'funder_scheme', label: 'scheme' }, { key: 'start_date', label: 'start_date' }, { key: 'end_date', label: 'end_date' },
  { key: 'amount', label: 'amount' }, { key: 'currency', label: 'currency' }, { key: 'funded_outputs_count', label: 'outputs' },
];
const csvRows = computed(() => grants.value.map((g) => ({ ...g, lead: leadName(g), lead_author: shortAuthorId(g.lead_investigator?.author?.id), institution: institution(g) })));

// Last, so everything the loaders touch exists before the first (immediate) run.
watch(() => ctx.funderId.value, () => { reload(); loadRows(); loadInbox(); }, { immediate: true });
</script>

<style scoped>
.filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.f-q { flex: 2 1 220px; }
.f-sel { flex: 1 1 200px; max-width: 260px; }
.f-year { flex: 0 1 120px; }
.table-wrap { overflow-x: auto; border: 1px solid #e5e5e5; border-radius: 8px; background: #fff; }
.grants-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.grants-table th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 8px 10px; border-bottom: 1px solid #eee; white-space: nowrap; }
.grants-table td { padding: 8px 10px; border-bottom: 1px solid #f2f2f2; vertical-align: top; }
.grants-table .num { text-align: right; }
.c-grant { min-width: 240px; max-width: 380px; }
.g-title { color: inherit; font-weight: 500; text-decoration: none; }
.g-title:hover { text-decoration: underline; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.c-actions { width: 40px; }
.nowrap { white-space: nowrap; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.row-pending td { opacity: .7; }
.edit-row td { background: #fafaf8; }
.claim-row { display: flex; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid #f0f0f0; }
.min-w-0 { min-width: 0; }
</style>
