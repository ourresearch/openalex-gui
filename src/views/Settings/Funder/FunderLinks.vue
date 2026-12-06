<template>
  <div>
    <funder-page-header :ctx="ctx" title="Links">
      Link works to your funder or to one of your grants, or remove a link that's wrong, one at a time or with a CSV.
      Researchers can change the same links; the latest change wins, and both sides see who made it.
    </funder-page-header>

    <template v-if="ctx.funderId.value">
      <v-tabs v-model="tab" density="compact" class="mb-4">
        <v-tab value="single" class="text-none">One at a time</v-tab>
        <v-tab value="bulk" class="text-none">Upload a CSV</v-tab>
        <v-tab value="recent" class="text-none">Recent changes <span v-if="recent.length" class="ml-1 text-medium-emphasis">{{ recent.length }}</span></v-tab>
      </v-tabs>

      <!-- Single -->
      <div v-if="tab === 'single'">
        <v-card variant="outlined" class="rounded-o pa-4 mb-4 bg-white">
          <div class="step-head">1. What to link</div>
          <v-btn-toggle v-model="kind" mandatory density="compact" variant="outlined" divided class="mb-3">
            <v-btn value="grant" size="small">One of your grants</v-btn>
            <v-btn value="funder" size="small">Your funder (no grant number)</v-btn>
          </v-btn-toggle>
          <template v-if="kind === 'grant'">
            <div v-if="grant" class="chosen mb-2">
              <v-icon size="16" color="success">mdi-check-circle</v-icon>
              <span class="mono">{{ grant.funder_award_id }}</span> · {{ grant.display_name }}
              <v-btn size="x-small" variant="text" @click="grant = null">Change</v-btn>
            </div>
            <award-search v-else :fixed-funder="ctx.funderId.value">
              <template #default="{ award }">
                <v-btn size="small" variant="flat" color="primary" @click="grant = award">Choose</v-btn>
              </template>
            </award-search>
          </template>
          <div v-else class="chosen">
            <v-icon size="16" color="success">mdi-check-circle</v-icon> {{ ctx.funder.value?.display_name || ctx.funderId.value }}
          </div>
        </v-card>

        <v-card variant="outlined" class="rounded-o pa-4 bg-white" :class="{ dim: !target }">
          <div class="step-head">2. Which works</div>
          <v-textarea v-model="workText" variant="outlined" density="compact" rows="3" hide-details :disabled="!target"
                      placeholder="DOIs or OpenAlex work IDs, one per line (e.g. 10.1038/s41586-024-00001-x or W2741809807)" />
          <v-btn class="mt-2" variant="flat" color="primary" :disabled="!target || !workText.trim()" :loading="looking" @click="lookUp">Look up</v-btn>
          <div v-if="notFound.length" class="text-body-2 text-medium-emphasis mt-2">Not found in OpenAlex: {{ notFound.join(', ') }}</div>
          <v-card v-if="found.length" variant="outlined" class="rounded-o mt-3 work-list">
            <grant-work-row v-for="w in found" :key="w.id" :work="w" :chips="stateChips(w)" :removed="pendingOf(w)?.action === 'remove'">
              <v-btn v-if="pendingOf(w)" size="small" variant="text" :loading="curOf().isBusy(w.id, targetShort)" @click="undo(w)">Undo</v-btn>
              <v-btn v-else-if="isLinked(w)" size="small" variant="outlined" color="error" :loading="curOf().isBusy(w.id, targetShort)" @click="unlink(w)">Remove link</v-btn>
              <v-btn v-else size="small" variant="flat" color="primary" :loading="curOf().isBusy(w.id, targetShort)" @click="link(w)">Add link</v-btn>
            </grant-work-row>
          </v-card>
        </v-card>
      </div>

      <!-- Bulk -->
      <div v-else-if="tab === 'bulk'">
        <v-card variant="outlined" class="rounded-o pa-4 mb-4 bg-white">
          <div class="text-body-2 mb-3">
            A CSV with one link per row: a <b>DOI</b> or <b>PMID</b>, your <b>grant number</b> (leave it empty to link only
            your funder), and <b>add</b> or <b>remove</b>. We show what matched before anything is saved.
          </div>
          <div class="text-caption text-medium-emphasis mb-3 mono">doi,funder_award_id,action<br>10.1234/abcd.5678,ABC-2024-001,add</div>
          <div class="add-row">
            <v-file-input v-model="bulkFile" accept=".csv,text/csv" label="Links file (CSV)" variant="outlined" density="compact" hide-details
                          prepend-icon="" prepend-inner-icon="mdi-paperclip" />
            <v-btn variant="flat" color="primary" :disabled="!bulkFileObj" :loading="uploading" @click="uploadBulk">Check file</v-btn>
          </div>
        </v-card>

        <v-card v-if="bulk" variant="outlined" class="rounded-o pa-4 mb-4 bg-white">
          <div class="font-weight-bold mb-2">What we found in {{ bulk.filename || 'your file' }}</div>
          <v-alert v-if="bulk.preview?.complete === false" type="info" variant="tonal" density="compact" class="mb-3">
            Matching your rows to works and grants in OpenAlex ({{ bulk.preview.pending }} left)…
          </v-alert>
          <div class="tiles mb-3">
            <stat-tile label="Links to add" :value="bulk.preview?.counts?.new ?? null" />
            <stat-tile label="Links to remove" :value="bulk.preview?.counts?.updates ?? null" />
            <stat-tile label="Repeated rows" :value="bulk.preview?.counts?.duplicates ?? null" />
            <stat-tile label="Rows we couldn't match" :value="bulk.preview?.counts?.unreadable ?? null" />
          </div>
          <div v-if="bulk.preview?.unreadable_rows?.length" class="text-body-2 text-medium-emphasis mb-3">
            <div v-for="u in bulk.preview.unreadable_rows.slice(0, 5)" :key="u.row">Row {{ u.row }}: {{ u.reason }}</div>
          </div>
          <v-alert v-if="(bulk.rows || 0) >= 500" type="info" variant="tonal" density="compact" class="mb-3">
            Large files go on the OpenAlex staff watch list after they're saved. Nothing is held back.
          </v-alert>
          <agree-box v-if="bulk.status === 'scanned' && bulk.preview?.complete !== false" :loading="agreeing" kind="links" @agree="agreeBulk" />
          <div v-else-if="bulk.status === 'scanned'" class="text-body-2 text-medium-emphasis">You can save once every row is checked.</div>
          <v-alert v-else type="success" variant="tonal" density="compact">Saved: the links apply the next night.</v-alert>
        </v-card>

        <upload-status-list :funder="ctx.funderFull.value" kind="links" :refresh="statusTick" />
      </div>

      <!-- Recent -->
      <div v-else>
        <v-card variant="outlined" class="rounded-o bg-white">
          <div v-if="!recent.length" class="pa-4 text-body-2 text-medium-emphasis">No link changes from your organization yet.</div>
          <div v-for="r in recent" :key="r.id" class="recent-row">
            <v-icon size="16" :color="r.action === 'add' ? 'success' : 'error'">{{ r.action === 'add' ? 'mdi-link-variant-plus' : 'mdi-link-variant-remove' }}</v-icon>
            <div class="flex-grow-1 min-w-0 text-body-2">
              {{ r.action === 'add' ? 'Linked' : 'Unlinked' }}
              <router-link :to="`/${r.property === 'awards' ? 'awards' : 'funders'}/${String(r.value).split('/').pop()}`">{{ String(r.value).split('/').pop() }}</router-link>
              {{ r.action === 'add' ? 'to' : 'from' }}
              <router-link :to="`/works/${String(r.entity_id).split('/').pop()}`">{{ String(r.entity_id).split('/').pop() }}</router-link>
              <span class="text-medium-emphasis"> · {{ r.user_name || 'your organization' }} · {{ formatRelativeDate(r.created) }}</span>
            </div>
            <v-chip size="x-small" variant="outlined">{{ statusMeta(r).label }}</v-chip>
          </div>
        </v-card>
      </div>
    </template>
  </div>
</template>

<script setup>
// Funder portal › Links (oxjob #3033). Single links are #2652's works curations, which a funder curator may write
// when the value is their own G or F: {entity:'works', entity_id:W, property:'awards'|'funders', action, value}.
// Bulk files go to POST /funder-uploads kind=links: scanned and previewed, then saved on agreement (CONTRACT.md §4).
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { api } from '@/api';
import FunderPageHeader from '@/components/FunderView/FunderPageHeader.vue';
import StatTile from '@/components/FunderView/StatTile.vue';
import AwardSearch from '@/components/Grants/AwardSearch.vue';
import GrantWorkRow from '@/components/Grants/GrantWorkRow.vue';
import AgreeBox from '@/components/FunderView/AgreeBox.vue';
import UploadStatusList from '@/components/FunderView/UploadStatusList.vue';
import { useFunderContext } from '@/grantCuration/useFunderContext';
import { useFundingCurations } from '@/composables/useFundingCurations';
import { listCurations, createFunderUpload, agreeFunderUpload, waitForUploadChecks, errorMessage } from '@/grantCuration/usersApi';
import { shortAwardId, shortWorkId } from '@/grantCuration/ids';
import { statusMeta, formatRelativeDate } from '@/composables/useCurationDescriptor';

defineOptions({ name: 'FunderLinks' });
useHead({ title: 'Links' });

const store = useStore();
const ctx = useFunderContext();
const tab = ref('single');
const kind = ref('grant');
const grant = ref(null);

const property = computed(() => (kind.value === 'grant' ? 'awards' : 'funders'));
const targetShort = computed(() => (kind.value === 'grant' ? shortAwardId(grant.value?.id) : ctx.funderId.value));
const target = computed(() => !!targetShort.value);

// The org's works rows, for pending state and the recent-changes list.
const rows = ref([]);
async function loadRows() {
  try {
    rows.value = (await listCurations({ entity: 'works' }, { maxPages: 5 })).filter((r) => ['awards', 'funders'].includes(r.property));
  } catch (e) {
    console.warn('funder links: rows failed', e);
  }
}
watch(() => ctx.funderId.value, loadRows, { immediate: true });

// One composable per property; the page swaps between them with the toggle.
const awardsCur = useFundingCurations('awards', async () => rows.value);
const fundersCur = useFundingCurations('funders', async () => rows.value);
const curOf = () => (property.value === 'awards' ? awardsCur : fundersCur);
watch(rows, () => { awardsCur.reconcile(); fundersCur.reconcile(); });

const workText = ref('');
const found = ref([]);
const notFound = ref([]);
const looking = ref(false);
const SELECT = 'id,doi,display_name,publication_year,type,primary_location,authorships,awards,funders';

async function lookUp() {
  const tokens = workText.value.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
  const dois = tokens.map((t) => t.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:/i, '')).filter((t) => /^10\./.test(t));
  const wids = tokens.map(shortWorkId).filter(Boolean);
  looking.value = true;
  try {
    const results = [];
    if (dois.length) {
      const r = await api.get('works', { filter: `doi:${dois.map(encodeURIComponent).join('|')}`, 'per-page': 50, select: SELECT }).catch(() => null);
      results.push(...(r?.results || []));
    }
    if (wids.length) {
      const r = await api.get('works', { filter: `ids.openalex:${wids.join('|')}`, 'per-page': 50, select: SELECT }).catch(() => null);
      results.push(...(r?.results || []));
    }
    found.value = results;
    const gotDois = new Set(results.map((w) => String(w.doi || '').toLowerCase().replace('https://doi.org/', '')));
    const gotIds = new Set(results.map((w) => shortWorkId(w.id)));
    notFound.value = [...dois.filter((d) => !gotDois.has(d.toLowerCase())), ...wids.filter((w) => !gotIds.has(w))];
  } finally {
    looking.value = false;
  }
}

const isLinked = (w) => (property.value === 'awards'
  ? (w.awards || []).some((a) => shortAwardId(a.id) === targetShort.value)
  : (w.funders || []).some((f) => String(f.id).endsWith(`/${targetShort.value}`)));
const pendingOf = (w) => curOf().changeFor(w.id, targetShort.value);
const stateChips = (w) => {
  const p = pendingOf(w);
  if (p?.action === 'add') return ['Link added · applies tonight'];
  if (isLinked(w)) return ['Linked'];
  return [];
};
const link = (w) => curOf().change(w.id, targetShort.value, 'add', { done: 'Link added. Applies tonight.' }).then(loadRows);
const unlink = (w) => curOf().change(w.id, targetShort.value, 'remove', { done: 'Link removed. Applies tonight.' }).then(loadRows);
const undo = (w) => curOf().undo(w.id, targetShort.value).then(loadRows);

// Recent link changes by the organization on this funder's records.
const recent = computed(() => rows.value
  .filter((r) => (r.property === 'funders' && String(r.value).endsWith(`/${ctx.funderId.value}`)) || r.property === 'awards')
  .slice(0, 100));

// --- bulk ---
const bulkFile = ref(null);
const bulkFileObj = computed(() => (Array.isArray(bulkFile.value) ? bulkFile.value[0] : bulkFile.value) || null);
const bulk = ref(null);
const uploading = ref(false);
const agreeing = ref(false);
const statusTick = ref(0);

async function uploadBulk() {
  uploading.value = true;
  try {
    bulk.value = await createFunderUpload({ file: bulkFileObj.value, kind: 'links', funder: ctx.funderFull.value });
    bulk.value.filename = bulk.value.filename || bulkFileObj.value?.name;
    statusTick.value += 1;
    waitForUploadChecks(bulk.value, (u) => { if (u.id === bulk.value?.id) bulk.value = { ...bulk.value, ...u }; }).catch(() => {});
  } catch (e) {
    store.commit('snackbar', errorMessage(e, "Couldn't read that file."));
  } finally {
    uploading.value = false;
  }
}
async function agreeBulk(body) {
  agreeing.value = true;
  try {
    bulk.value = { ...bulk.value, ...(await agreeFunderUpload(bulk.value.id, body)) };
    store.commit('snackbar', 'Saved. The links apply the next night.');
    statusTick.value += 1;
    loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    agreeing.value = false;
  }
}
</script>

<style scoped>
.step-head { font-size: 12px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; color: #5c5c5c; margin-bottom: 8px; }
.chosen { display: flex; align-items: center; gap: 6px; font-size: 14px; flex-wrap: wrap; }
.dim { opacity: .6; }
.work-list { background: #fff; overflow: hidden; }
.add-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.add-row > :first-child { flex: 1 1 260px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.recent-row { display: flex; gap: 10px; align-items: center; padding: 10px 14px; border-top: 1px solid #f0f0f0; }
.recent-row:first-of-type { border-top: none; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.min-w-0 { min-width: 0; }
</style>
