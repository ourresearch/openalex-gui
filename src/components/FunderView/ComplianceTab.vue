<template>
  <div class="fv-tab">
    <div class="panel mb-4">
      <div class="panel-head">
        <span class="fv-h">Your open-access policy</span>
        <v-spacer />
        <span v-if="!ctx.isOwnFunder.value" class="text-caption text-medium-emphasis">Only this funder's curators can change it.</span>
      </div>
      <div class="policy">
        <v-text-field v-model.number="policy.embargo_months" type="number" min="0" label="Embargo (months after publication)" variant="outlined"
                      density="compact" hide-details :disabled="!editable" />
        <v-select v-model="policy.licenses" :items="LICENSE_OPTIONS" item-title="title" item-value="value" multiple chips closable-chips
                  label="Licences you accept (empty: any open copy)" variant="outlined" density="compact" hide-details :disabled="!editable" />
        <v-text-field v-model="policy.applies_from" type="date" label="Applies to grants starting on or after" variant="outlined" density="compact"
                      hide-details :disabled="!editable" />
        <v-select v-model="policy.types" :items="TYPE_OPTIONS" multiple chips closable-chips label="Output types it covers" variant="outlined"
                  density="compact" hide-details :disabled="!editable" />
        <v-checkbox v-model="policy.require_repository" label="Requires a copy in a repository (e.g. Europe PMC)" hide-details density="compact"
                    :disabled="!editable" />
      </div>
      <div v-if="editable" class="d-flex ga-2 align-center mt-2">
        <v-btn variant="flat" color="primary" :loading="saving" :disabled="!dirty" @click="save">Save policy</v-btn>
        <v-btn variant="text" :disabled="!dirty" @click="run">Preview without saving</v-btn>
        <span v-if="savedAt" class="text-caption text-medium-emphasis">Saved.</span>
      </div>
    </div>

    <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
    <template v-else>
      <div class="tiles mb-3">
        <stat-tile label="Compliant" :value="summary.compliant.length" :sub="share('compliant')" />
        <stat-tile label="Overdue (no open copy)" :value="summary.overdue.length" :sub="share('overdue')" />
        <stat-tile label="Non-compliant (open, but not as required)" :value="summary.non_compliant.length" :sub="share('non_compliant')" />
        <stat-tile label="Not yet due" :value="summary.not_yet_due.length" :sub="share('not_yet_due')" />
      </div>
      <div class="text-caption text-medium-emphasis mb-3">
        Checked on the {{ fmt(checked) }} most recent outputs naming you<span v-if="totalWorks > checked"> of
        <api-number :value="totalWorks" :to="serpRoute('works', baseFilter)" :api="baseUrl" /></span>;
        {{ fmt(summary.out_of_scope) }} fall outside the policy. Computed in your browser from the public API; the rules
        are yours.
      </div>

      <v-tabs v-model="list" density="compact" class="mb-2">
        <v-tab value="overdue" class="text-none">Overdue {{ summary.overdue.length }}</v-tab>
        <v-tab value="non_compliant" class="text-none">Non-compliant {{ summary.non_compliant.length }}</v-tab>
        <v-tab value="not_yet_due" class="text-none">Not yet due {{ summary.not_yet_due.length }}</v-tab>
        <v-tab value="compliant" class="text-none">Compliant {{ summary.compliant.length }}</v-tab>
      </v-tabs>
      <div class="d-flex mb-2"><v-spacer /><csv-button :rows="csvRows" :columns="CSV_COLUMNS" :filename="`compliance-${list}-${F}.csv`" /></div>
      <div class="table-wrap">
        <table class="t">
          <thead><tr><th>Output</th><th>Published</th><th>Due</th><th>OA status</th><th>Where it's open</th><th>Your grants</th></tr></thead>
          <tbody>
            <tr v-for="r in summary[list].slice(0, shown)" :key="r.work.id">
              <td class="c-title"><router-link :to="`/works/${shortWorkId(r.work.id)}`">{{ r.work.display_name }}</router-link></td>
              <td class="nowrap">{{ r.work.publication_date }}</td>
              <td class="nowrap">{{ r.due || '—' }}</td>
              <td class="nowrap">{{ r.work.open_access?.oa_status || '—' }}</td>
              <td>{{ whereOpen(r) }}</td>
              <td><span v-for="a in ourAwards(r.work)" :key="a.id" class="mono mr-1">{{ a.funder_award_id }}</span></td>
            </tr>
          </tbody>
        </table>
        <div v-if="!summary[list].length" class="pa-3 text-body-2 text-medium-emphasis">None.</div>
      </div>
      <v-btn v-if="summary[list].length > shown" size="small" variant="text" class="mt-2" @click="shown += 50">Show more</v-btn>
    </template>
  </div>
</template>

<script setup>
// Funder view › Compliance (oxjob #3033), on the AHA dashboard's pattern: the funder sets its policy (users-api
// organizations.funder_policy, PATCH /organizations/<id>/funder-policy); the lists are computed here from the public
// API's locations, licences and dates (src/grantCuration/compliance.js).
import { ref, reactive, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { api } from '@/api';
import StatTile from '@/components/FunderView/StatTile.vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';
import { DEFAULT_POLICY, LICENSE_OPTIONS, normalizePolicy, summarize } from '@/grantCuration/compliance';
import { getOrganization, patchFunderPolicy, errorMessage } from '@/grantCuration/usersApi';
import { listOf, apiQueryUrl, serpRoute, fmt, pct, fmtPct } from '@/grantCuration/publicApi';
import { shortWorkId, shortAwardId, shortFunderId } from '@/grantCuration/ids';

defineOptions({ name: 'ComplianceTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const store = useStore();
const F = computed(() => props.ctx.funderId.value);
const TYPE_OPTIONS = ['article', 'review', 'preprint', 'book-chapter', 'book', 'dataset', 'letter'];
const MAX = 1000;
const SELECT = 'id,display_name,publication_date,publication_year,type,open_access,locations,best_oa_location,primary_location,awards';

const policy = reactive({ ...DEFAULT_POLICY });
const saved = ref(JSON.stringify(DEFAULT_POLICY));
const saving = ref(false);
const savedAt = ref(null);
const editable = computed(() => props.ctx.isOwnFunder.value && !!props.ctx.orgId.value);
const dirty = computed(() => JSON.stringify(normalizePolicy(policy)) !== saved.value);

const works = ref([]);
const totalWorks = ref(0);
const checked = ref(0);
const awardStarts = ref({});
const loading = ref(true);
const list = ref('overdue');
const shown = ref(50);
const applied = ref(normalizePolicy(DEFAULT_POLICY));

const baseFilter = computed(() => `funders.id:${F.value}`);
const baseUrl = computed(() => apiQueryUrl('works', { filter: baseFilter.value }));
const summary = computed(() => summarize(works.value, applied.value, { funderId: F.value, awardStarts: awardStarts.value }));
const inScopeCount = computed(() => ['compliant', 'non_compliant', 'overdue', 'not_yet_due'].reduce((s, k) => s + summary.value[k].length, 0));
const share = (k) => `${fmtPct(pct(summary.value[k].length, inScopeCount.value))} of outputs in scope`;
const ourAwards = (w) => (w.awards || []).filter((a) => shortFunderId(a.funder_id) === F.value);
function whereOpen(r) {
  if (r.location) return [r.location.source?.display_name, r.location.license].filter(Boolean).join(' · ') || 'open copy';
  const open = (r.work.locations || []).filter((l) => l.is_oa);
  return open.length ? open.map((l) => [l.source?.display_name || 'unknown', l.license || 'no licence'].join(' · ')).slice(0, 2).join('; ') : 'nowhere';
}

async function loadPolicy() {
  if (!editable.value) return;
  try {
    const org = await getOrganization(props.ctx.orgId.value);
    const p = normalizePolicy(org?.funder_policy?.[props.ctx.funderFull.value] || org?.funder_policy);
    Object.assign(policy, p);
    saved.value = JSON.stringify(p);
    applied.value = p;
  } catch (e) {
    console.warn('compliance: policy load failed', e);
  }
}

async function save() {
  saving.value = true;
  try {
    const p = normalizePolicy(policy);
    // users-api types applies_from as an ISO date: no date is null, not ''.
    await patchFunderPolicy(props.ctx.orgId.value, { ...p, applies_from: p.applies_from || null });
    saved.value = JSON.stringify(p);
    savedAt.value = Date.now();
    store.commit('snackbar', 'Policy saved.');
    run();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    saving.value = false;
  }
}

function run() {
  applied.value = normalizePolicy(policy);
  shown.value = 50;
}

async function loadWorks() {
  loading.value = true;
  const { results, count } = await listOf('works', { filter: baseFilter.value, sort: 'publication_date:desc', select: SELECT }, { max: MAX });
  works.value = results;
  totalWorks.value = count;
  checked.value = results.length;
  // Grant start dates decide whether the policy applies (when it has an applies-from date).
  const ids = [...new Set(results.flatMap((w) => ourAwards(w).map((a) => shortAwardId(a.id))))].slice(0, 500);
  const starts = {};
  for (let i = 0; i < ids.length; i += 50) {
    const r = await api.get('awards', { filter: `id:${ids.slice(i, i + 50).join('|')}`, 'per-page': 50, select: 'id,start_date,start_year' }).catch(() => null);
    (r?.results || []).forEach((a) => { starts[shortAwardId(a.id)] = a.start_date || (a.start_year ? `${a.start_year}-01-01` : null); });
  }
  awardStarts.value = starts;
  loading.value = false;
}

const CSV_COLUMNS = [
  { key: 'id', label: 'openalex_id' }, { key: 'title', label: 'title' }, { key: 'published', label: 'published' }, { key: 'due', label: 'due' },
  { key: 'oa', label: 'oa_status' }, { key: 'where', label: 'where_open' }, { key: 'grants', label: 'your_grants' },
];
const csvRows = computed(() => summary.value[list.value].map((r) => ({
  id: r.work.id, title: r.work.display_name, published: r.work.publication_date, due: r.due, oa: r.work.open_access?.oa_status,
  where: whereOpen(r), grants: ourAwards(r.work).map((a) => a.funder_award_id).join('; '),
})));

watch(F, async () => { await loadPolicy(); loadWorks(); }, { immediate: true });
</script>

<style scoped>
.fv-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #5c5c5c; line-height: 1.4; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
.panel-head { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; }
.policy { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; align-items: center; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.table-wrap { overflow-x: auto; border: 1px solid #e5e5e5; border-radius: 8px; background: #fff; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 8px 10px; border-bottom: 1px solid #eee; white-space: nowrap; }
.t td { padding: 7px 10px; border-bottom: 1px solid #f2f2f2; vertical-align: top; }
.c-title { min-width: 260px; max-width: 440px; }
.c-title a { color: inherit; text-decoration: none; }
.c-title a:hover { text-decoration: underline; }
.nowrap { white-space: nowrap; }
.mono { font-family: 'SF Mono', Monaco, monospace; font-size: 12px; }
</style>
