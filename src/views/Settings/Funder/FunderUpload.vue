<template>
  <div>
    <funder-page-header :ctx="ctx" title="Submit grant data">
      Send us your grant records in whatever shape you keep them. We scan the file for confidential data, show you
      exactly what will appear on OpenAlex, and load it only after you agree.
    </funder-page-header>

    <template v-if="ctx.funderId.value">
      <v-alert type="info" variant="tonal" density="compact" class="mb-4">
        If your grant data is on a public website or open data portal, that's still the best route: we refresh it on a
        schedule. <router-link to="/support">Tell us where it lives</router-link>.
      </v-alert>

      <ol class="steps mb-4">
        <li v-for="(s, i) in STEPS" :key="s" :class="{ on: i === step, done: i < step }">
          <span class="step-n">{{ i < step ? '✓' : i + 1 }}</span><span class="step-t">{{ s }}</span>
        </li>
      </ol>

      <!-- 1. Upload -->
      <v-card v-if="step === 0" variant="outlined" class="rounded-o pa-5 bg-white">
        <div class="text-body-2 mb-3">
          A CSV (or an Excel sheet saved as CSV) with a header row, one grant per row. Your own column names are fine;
          you'll map them in step 3.
        </div>
        <div class="add-row">
          <v-file-input v-model="file" accept=".csv,.xlsx,text/csv" label="Grant data file" variant="outlined" density="compact" hide-details
                        prepend-icon="" prepend-inner-icon="mdi-paperclip" />
          <v-btn variant="flat" color="primary" :disabled="!fileObj" :loading="busy" @click="upload">Upload and scan</v-btn>
        </div>
        <div class="text-caption text-medium-emphasis mt-2">
          Nothing is stored past this session until you agree in step 4. The raw file is private and is deleted once it's
          loaded, or after 30 days.
        </div>
      </v-card>

      <!-- 2. Scan -->
      <v-card v-else-if="step === 1" variant="outlined" class="rounded-o pa-5 bg-white">
        <div class="font-weight-bold mb-1">Scan for confidential data</div>
        <div class="text-body-2 text-medium-emphasis mb-3">
          We checked every column for personal contact details, dates of birth, gender or ethnicity, unsuccessful or
          pending applications, reviewer names and scores, and internal budget lines or notes. Flagged columns are left
          out unless you tick them.
        </div>
        <div v-if="!flags.length" class="text-body-2 mb-3">
          <v-icon color="success" size="18">mdi-check-circle</v-icon> Nothing flagged in {{ upload_.columns?.length || 0 }} columns.
        </div>
        <div v-else class="table-wrap mb-3">
          <table class="t">
            <thead><tr><th>Column</th><th>Why we flagged it</th><th>Example</th><th>Keep it</th></tr></thead>
            <tbody>
              <tr v-for="f in flags" :key="f.column" :class="{ dropped: f.drop !== false && !keep.includes(f.column) }">
                <td class="mono">{{ f.column }}</td>
                <td>{{ f.why || f.reason }}</td>
                <td class="mono text-medium-emphasis">{{ f.reason === 'not_funded_status' ? f.sample : mask(f.sample) }}</td>
                <td>
                  <v-checkbox v-if="f.drop !== false" v-model="keep" :value="f.column" hide-details density="compact" :aria-label="`Keep column ${f.column}`" />
                  <span v-else class="text-caption">Kept (GDPR note)</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="gdpr text-body-2 mb-4">
          <v-icon size="16">mdi-shield-account-outline</v-icon>
          Investigator names stay: we need them to link grants to researchers' profiles. They are personal data under GDPR;
          tell us if your policy removes them after a project ends, and we'll do the same.
        </div>
        <div class="d-flex ga-2">
          <v-btn variant="flat" color="primary" :loading="busy" @click="toPreview">Continue to preview</v-btn>
          <v-btn variant="text" @click="restart">Start over</v-btn>
        </div>
      </v-card>

      <!-- 3. Preview -->
      <div v-else-if="step === 2">
        <v-card variant="outlined" class="rounded-o pa-5 mb-4 bg-white">
          <div class="font-weight-bold mb-1">Your columns, mapped to OpenAlex grant fields</div>
          <div class="text-body-2 text-medium-emphasis mb-3">We guessed; fix anything that's wrong. Unmapped columns are left out.</div>
          <div class="mapping">
            <template v-for="c in mappableColumns" :key="c">
              <div class="map-col mono">{{ c }}</div>
              <v-select :model-value="mapping[c] || null" :items="fieldOptions" item-title="title" item-value="value" variant="outlined"
                        density="compact" hide-details :aria-label="`OpenAlex field for ${c}`" @update:model-value="setMapping(c, $event)" />
            </template>
          </div>
        </v-card>

        <v-alert v-if="checking" type="info" variant="tonal" density="compact" class="mb-3">
          Checking your grant numbers against OpenAlex ({{ upload_.preview?.pending }} left)…
        </v-alert>
        <div v-if="excludedNotFunded" class="text-body-2 text-medium-emphasis mb-2">
          {{ excludedNotFunded.toLocaleString() }} {{ excludedNotFunded === 1 ? 'row is' : 'rows are' }} left out: the status says not funded.
        </div>
        <div class="tiles mb-4">
          <stat-tile label="New grants" :value="counts.new ?? null" />
          <stat-tile label="Updates to grants we hold" :value="counts.updates ?? null" />
          <stat-tile label="Likely duplicates" :value="counts.duplicates ?? null" />
          <stat-tile label="Rows we couldn't read" :value="counts.unreadable ?? null" />
        </div>

        <v-card variant="outlined" class="rounded-o pa-5 mb-4 bg-white">
          <div class="font-weight-bold mb-2">Field completeness, before and after</div>
          <div class="table-wrap">
            <table class="t">
              <thead><tr><th>Field</th><th class="num">Now on OpenAlex</th><th class="num">With your file</th><th /></tr></thead>
              <tbody>
                <tr v-for="f in completenessRows" :key="f.field">
                  <td>{{ fieldLabel(f.field) }}</td>
                  <td class="num">{{ f.before == null ? '—' : `${f.before}%` }}</td>
                  <td class="num"><b>{{ f.after == null ? '—' : `${f.after}%` }}</b></td>
                  <td class="bar-cell"><div class="cbar"><div class="cbar-b" :style="{ width: `${f.before || 0}%` }" /><div class="cbar-a" :style="{ width: `${Math.max(0, (f.after || 0) - (f.before || 0))}%` }" /></div></td>
                </tr>
              </tbody>
            </table>
          </div>
        </v-card>

        <div class="font-weight-bold mb-2">20 records, as they will appear on OpenAlex</div>
        <div class="records mb-4">
          <v-card v-for="(r, i) in records" :key="i" variant="outlined" class="rounded-o pa-4 bg-white record">
            <div class="text-caption text-medium-emphasis">{{ ctx.funder.value?.display_name }}<span v-if="r.funder_scheme"> · {{ r.funder_scheme }}</span></div>
            <div class="font-weight-bold record-title">{{ r.title || r.funder_award_id }}</div>
            <div v-if="r.description" class="text-body-2 text-medium-emphasis record-desc">{{ r.description }}</div>
            <dl class="facts text-body-2 mt-2">
              <dt>Grant number</dt><dd class="mono">{{ r.funder_award_id }}</dd>
              <template v-if="r.amount != null"><dt>Amount</dt><dd>{{ grantAmount(r) }}</dd></template>
              <template v-if="r.start_date || r.end_date"><dt>Dates</dt><dd>{{ grantDates(r) }}</dd></template>
              <template v-if="r.funding_type"><dt>Type</dt><dd>{{ r.funding_type }}</dd></template>
              <template v-if="r.lead_investigator"><dt>Lead</dt><dd>{{ [r.lead_investigator.given_name, r.lead_investigator.family_name].filter(Boolean).join(' ') }}</dd></template>
              <template v-if="r.institution?.name || r.lead_investigator?.affiliation?.name"><dt>Institution</dt><dd>{{ r.institution?.name || r.lead_investigator.affiliation.name }}</dd></template>
              <template v-if="r.existing_award"><dt>Updates</dt><dd><router-link :to="`/awards/${String(r.existing_award).split('/').pop()}`">{{ String(r.existing_award).split('/').pop() }}</router-link></dd></template>
            </dl>
          </v-card>
          <div v-if="!records.length" class="text-body-2 text-medium-emphasis">No readable records. Check the grant number mapping.</div>
        </div>
        <div class="d-flex ga-2">
          <v-btn variant="flat" color="primary" :disabled="!records.length || checking" @click="step = 3">Looks right: continue</v-btn>
          <v-btn variant="text" @click="step = 1">Back to the scan</v-btn>
        </div>
      </div>

      <!-- 4. Agree -->
      <v-card v-else-if="step === 3" variant="outlined" class="rounded-o pa-5 bg-white">
        <div class="text-body-2 mb-3">
          {{ (counts.new || 0).toLocaleString() }} new grants and {{ (counts.updates || 0).toLocaleString() }} updates from
          {{ upload_.filename || 'your file' }}, without {{ droppedCount }} flagged {{ droppedCount === 1 ? 'column' : 'columns' }}.
        </div>
        <agree-box :loading="busy" @agree="agree" />
        <v-btn class="mt-3" variant="text" @click="step = 2">Back to the preview</v-btn>
      </v-card>

      <!-- 5. Status -->
      <v-card v-else variant="outlined" class="rounded-o pa-5 mb-4 bg-white">
        <v-icon color="success" size="22">mdi-check-circle</v-icon>
        <span class="font-weight-bold ml-1">Submitted.</span>
        <div class="text-body-2 mt-2">
          Your grant data goes into the next load of {{ ctx.funder.value?.display_name || 'your' }} grants on OpenAlex, as
          your own source. A newer full file replaces this one. You'll see it as "Loaded" below.
        </div>
        <v-btn class="mt-3" variant="outlined" @click="restart">Upload another file</v-btn>
      </v-card>

      <upload-status-list class="mt-6" :funder="ctx.funderFull.value" kind="grants" :refresh="tick" />
    </template>
  </div>
</template>

<script setup>
// Funder portal › Submit grant data (oxjob #3033): upload → scan → preview → agree → status, through users-api's
// /funder-uploads (CONTRACT.md §4). Uploads are source data, not curations: walden loads them as the funder's own
// source with provenance 'funder_upload'.
import { ref, computed } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import FunderPageHeader from '@/components/FunderView/FunderPageHeader.vue';
import StatTile from '@/components/FunderView/StatTile.vue';
import AgreeBox from '@/components/FunderView/AgreeBox.vue';
import UploadStatusList from '@/components/FunderView/UploadStatusList.vue';
import { useFunderContext } from '@/grantCuration/useFunderContext';
import { createFunderUpload, patchFunderUpload, agreeFunderUpload, waitForUploadChecks, UPLOAD_TARGET_LABELS, errorMessage } from '@/grantCuration/usersApi';
import { grantDates, grantAmount } from '@/views/Settings/grantFormat';

defineOptions({ name: 'FunderUpload' });
useHead({ title: 'Submit grant data' });

const STEPS = ['Upload', 'Scan', 'Preview', 'Agree', 'Status'];
// The mapping targets come from users-api (upload.targets); the labels are UPLOAD_TARGET_LABELS.
const fieldLabel = (f) => UPLOAD_TARGET_LABELS[f] || String(f).replace(/_/g, ' ');

const store = useStore();
const ctx = useFunderContext();
const step = ref(0);
const file = ref(null);
const fileObj = computed(() => (Array.isArray(file.value) ? file.value[0] : file.value) || null);
const upload_ = ref({});
const keep = ref([]);
const busy = ref(false);
const tick = ref(0);

const flags = computed(() => upload_.value.scan?.flags || []);
const mapping = computed(() => upload_.value.mapping || {});
const counts = computed(() => upload_.value.preview?.counts || {});
const records = computed(() => upload_.value.preview?.records || []);
const droppable = computed(() => flags.value.filter((f) => f.drop !== false));
const droppedCount = computed(() => droppable.value.filter((f) => !keep.value.includes(f.column)).length);
const mappableColumns = computed(() => (upload_.value.columns || []).filter((c) => !droppable.value.some((f) => f.column === c) || keep.value.includes(c)));
const fieldOptions = computed(() => [{ title: "Don't import", value: null },
  ...(upload_.value.targets || []).map((t) => ({ value: t, title: fieldLabel(t) }))]);
const checking = computed(() => upload_.value.preview?.complete === false);
const excludedNotFunded = computed(() => upload_.value.preview?.excluded_not_funded || 0);
const completenessRows = computed(() => {
  const c = upload_.value.completeness || {};
  const fields = [...new Set([...Object.keys(c.before || {}), ...Object.keys(c.after || {})])];
  return fields.map((field) => ({ field, before: c.before?.[field], after: c.after?.[field] }));
});

// Show a flagged value's shape, not the value itself.
const mask = (s) => String(s || '').replace(/[A-Za-z]/g, 'x').replace(/\d/g, '9').slice(0, 24);

async function run(fn, fallback) {
  busy.value = true;
  try {
    await fn();
  } catch (e) {
    store.commit('snackbar', errorMessage(e, fallback));
  } finally {
    busy.value = false;
  }
}

// Keep polling while users-api checks the file's grant numbers against OpenAlex.
function waitChecks() {
  const filename = upload_.value.filename;
  waitForUploadChecks(upload_.value, (u) => { if (u.id === upload_.value.id) upload_.value = { ...u, filename: u.filename || filename }; })
    .catch(() => {});
}

const upload = () => run(async () => {
  upload_.value = await createFunderUpload({ file: fileObj.value, kind: 'grants', funder: ctx.funderFull.value });
  upload_.value.filename = upload_.value.filename || fileObj.value?.name;
  keep.value = [...(upload_.value.keep_columns || [])];
  step.value = 1;
  tick.value += 1;
}, "Couldn't read that file. Upload a CSV with a header row.");

const toPreview = () => run(async () => {
  const filename = upload_.value.filename;
  upload_.value = { ...(await patchFunderUpload(upload_.value.id, { keep_columns: keep.value })), filename };
  step.value = 2;
  waitChecks();
});

const setMapping = (column, field) => run(async () => {
  const filename = upload_.value.filename;
  upload_.value = { ...(await patchFunderUpload(upload_.value.id, { mapping: { [column]: field } })), filename };
  waitChecks();
});

const agree = (body) => run(async () => {
  await agreeFunderUpload(upload_.value.id, body);
  step.value = 4;
  tick.value += 1;
  store.commit('snackbar', 'Submitted. Thank you.');
});

function restart() {
  step.value = 0;
  upload_.value = {};
  file.value = null;
  keep.value = [];
}
</script>

<style scoped>
.steps { display: flex; gap: 6px; list-style: none; padding: 0; margin: 0; flex-wrap: wrap; }
.steps li { display: flex; align-items: center; gap: 6px; font-size: 13px; color: #8a8a8a; padding: 4px 10px 4px 4px; border-radius: 16px; background: #f2f2f0; }
.steps li.on { color: #1a1a1a; background: #e6edfb; font-weight: 600; }
.steps li.done { color: #2e7d32; }
.step-n { width: 20px; height: 20px; border-radius: 50%; background: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; }
.add-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.add-row > :first-child { flex: 1 1 280px; }
.table-wrap { overflow-x: auto; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 6px 8px; border-bottom: 1px solid #eee; }
.t td { padding: 6px 8px; border-bottom: 1px solid #f3f3f3; vertical-align: middle; }
.t .num { text-align: right; white-space: nowrap; }
.dropped td:not(:last-child) { color: #9a9a9a; text-decoration: line-through; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.gdpr { background: #f7f7f5; border-radius: 6px; padding: 8px 10px; }
.mapping { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(200px, 2fr); gap: 8px 12px; align-items: center; }
.map-col { font-size: 13px; overflow-wrap: anywhere; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; }
.bar-cell { width: 35%; }
.cbar { display: flex; height: 8px; background: #f1f1ef; border-radius: 4px; overflow: hidden; }
.cbar-b { background: #9aa7bf; }
.cbar-a { background: #2e7d32; }
.records { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 10px; }
.record-title { line-height: 1.3; margin: 2px 0; }
.record-desc { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 0; }
.facts dt { color: #6b6b6b; }
.facts dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .mapping { grid-template-columns: 1fr; }
  .records { grid-template-columns: 1fr; }
}
</style>
