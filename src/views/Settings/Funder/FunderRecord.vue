<template>
  <div>
    <funder-page-header :ctx="ctx" title="Funder record">
      How OpenAlex recognises you. ROR owns your name, country and identifiers; you keep the matching layer: the names
      and grant-number formats we use to find you in funding statements. Changes apply the next night.
    </funder-page-header>

    <template v-if="ctx.funderId.value">
      <!-- Identity from ROR -->
      <settings-section title="Identity (from ROR)">
        <settings-row label="Name" :description="ctx.funder.value?.ids?.ror ? 'From your ROR record' : 'This record has no ROR ID'">
          <span class="text-body-2">{{ ctx.funder.value?.display_name || '—' }}</span>
        </settings-row>
        <settings-row label="Country">
          <span class="text-body-2">{{ ctx.funder.value?.country_code || '—' }}</span>
        </settings-row>
        <settings-row label="ROR ID">
          <a v-if="ctx.funder.value?.ids?.ror" :href="ctx.funder.value.ids.ror" target="_blank" rel="noopener" class="text-body-2">
            {{ String(ctx.funder.value.ids.ror).replace('https://ror.org/', '') }}
          </a>
          <span v-else class="text-body-2 text-medium-emphasis">none</span>
        </settings-row>
        <settings-row label="Wrong name, country or ROR?" description="ROR keeps these; a change there reaches OpenAlex on our next ROR sync.">
          <v-btn size="small" variant="outlined" :href="ROR_REQUEST_URL" target="_blank" rel="noopener" append-icon="mdi-open-in-new">
            Request a change in ROR
          </v-btn>
        </settings-row>
      </settings-section>

      <!-- Name variants -->
      <settings-section title="Name variants used for matching">
        <div class="pa-4">
          <p class="text-body-2 text-medium-emphasis mb-3">
            Other names, acronyms and translations researchers use for you in acknowledgements. We match funding
            statements against these.
          </p>
          <div class="chip-row mb-3">
            <v-chip v-for="n in servedVariants" :key="'s' + n" size="small" variant="outlined">{{ n }}<span class="ml-1 text-medium-emphasis">· ROR</span></v-chip>
            <v-chip v-for="v in curated('alternate_names')" :key="v.value" size="small" variant="outlined"
                    :color="v.state === 'removing' ? 'error' : 'primary'" :class="{ struck: v.state === 'removing' }">
              {{ v.value }}<span class="ml-1 text-medium-emphasis">· {{ stateText(v) }}</span>
              <template #append>
                <v-btn v-if="v.state === 'removing'" size="x-small" variant="text" class="ml-1 px-1" @click="post('alternate_names', 'add', v.value)">Undo</v-btn>
                <v-btn v-else icon="mdi-close" size="x-small" variant="text" density="compact" class="ml-1" :aria-label="`Remove ${v.value}`"
                       @click="post('alternate_names', 'remove', v.value)" />
              </template>
            </v-chip>
            <span v-if="!servedVariants.length && !curated('alternate_names').length" class="text-body-2 text-medium-emphasis">None yet.</span>
          </div>
          <div class="add-row">
            <v-text-field v-model="variant" variant="outlined" density="compact" hide-details placeholder="e.g. an acronym or translated name"
                          @keyup.enter="previewVariant" />
            <v-btn variant="outlined" :loading="previewing" :disabled="!variant.trim()" @click="previewVariant">Preview</v-btn>
            <v-btn variant="flat" color="primary" :disabled="!variant.trim() || saving" @click="addVariant">Add</v-btn>
          </div>
          <div v-if="preview" class="preview-box text-body-2 mt-3">
            <div>
              "{{ preview.text }}" appears in the full text of
              <api-number :value="preview.total" :to="serpRoute('works', preview.totalFilter)" :api="preview.totalApi" /> works;
              <api-number :value="preview.unlinked" :to="serpRoute('works', preview.unlinkedFilter)" :api="preview.unlinkedApi" />
              of them aren't linked to you yet.
            </div>
            <div class="text-caption text-medium-emphasis mt-1">
              Full text covers the works we have the text of; acknowledgements elsewhere aren't counted here.
            </div>
            <v-alert v-if="preview.collisions.length" type="warning" variant="tonal" density="compact" class="mt-2">
              This also matches
              <span v-for="(c, i) in preview.collisions" :key="c.id">
                <router-link :to="`/funders/${shortFunderId(c.id)}`" target="_blank">{{ c.display_name }}</router-link>{{ i + 1 < preview.collisions.length ? ', ' : '' }}
              </span>.
              You can still add it; OpenAlex staff will look at the overlap.
            </v-alert>
          </div>
        </div>
      </settings-section>

      <!-- Names not to match -->
      <settings-section title="Names not to match">
        <div class="pa-4">
          <p class="text-body-2 text-medium-emphasis mb-3">
            Names that look like yours but mean someone else (an acronym another funder shares, say). We won't link a
            funding statement to you on these alone.
          </p>
          <div class="chip-row mb-3">
            <v-chip v-for="v in curated('excluded_names')" :key="v.value" size="small" variant="outlined"
                    :color="v.state === 'removing' ? 'error' : undefined" :class="{ struck: v.state === 'removing' }">
              {{ v.value }}<span class="ml-1 text-medium-emphasis">· {{ stateText(v) }}</span>
              <template #append>
                <v-btn v-if="v.state === 'removing'" size="x-small" variant="text" class="ml-1 px-1" @click="post('excluded_names', 'add', v.value)">Undo</v-btn>
                <v-btn v-else icon="mdi-close" size="x-small" variant="text" density="compact" class="ml-1" :aria-label="`Remove ${v.value}`"
                       @click="post('excluded_names', 'remove', v.value)" />
              </template>
            </v-chip>
            <span v-if="!curated('excluded_names').length" class="text-body-2 text-medium-emphasis">None.</span>
          </div>
          <div class="add-row">
            <v-text-field v-model="excluded" variant="outlined" density="compact" hide-details placeholder="A name that isn't you"
                          @keyup.enter="addSimple('excluded_names', excluded); excluded = ''" />
            <v-btn variant="flat" color="primary" :disabled="!excluded.trim() || saving" @click="addSimple('excluded_names', excluded); excluded = ''">Add</v-btn>
          </div>
        </div>
      </settings-section>

      <!-- Grant-number formats -->
      <settings-section title="Grant-number formats">
        <div class="pa-4">
          <p class="text-body-2 text-medium-emphasis mb-3">
            What your grant numbers look like. Give an example ("ABC-2024-12345") or a pattern starting with
            <code>re:</code> ("re:^ABC-\d{4}-\d{5}$"). We use them to resolve unlinked numbers and to suggest grants to claim.
          </p>
          <div class="chip-row mb-3">
            <v-chip v-for="v in curated('award_id_patterns')" :key="v.value" size="small" variant="outlined" class="mono"
                    :color="v.state === 'removing' ? 'error' : undefined" :class="{ struck: v.state === 'removing' }">
              {{ v.value }}<span class="ml-1 text-medium-emphasis">· {{ stateText(v) }}{{ patternHits[v.value] != null ? ` · fits ${patternHits[v.value]}% of your numbers` : '' }}</span>
              <template #append>
                <v-btn v-if="v.state === 'removing'" size="x-small" variant="text" class="ml-1 px-1" @click="post('award_id_patterns', 'add', v.value)">Undo</v-btn>
                <v-btn v-else icon="mdi-close" size="x-small" variant="text" density="compact" class="ml-1" :aria-label="`Remove ${v.value}`"
                       @click="post('award_id_patterns', 'remove', v.value)" />
              </template>
            </v-chip>
            <span v-if="!curated('award_id_patterns').length" class="text-body-2 text-medium-emphasis">None yet.</span>
          </div>
          <div class="add-row">
            <v-text-field v-model="pattern" variant="outlined" density="compact" hide-details="auto" class="mono"
                          placeholder="Example number, or re:pattern" :error-messages="patternError" />
            <v-btn variant="flat" color="primary" :disabled="!pattern.trim() || !!patternError || saving" @click="addSimple('award_id_patterns', pattern); pattern = ''">Add</v-btn>
          </div>
          <div v-if="pattern.trim() && !patternError && sampleNumbers.length" class="text-caption text-medium-emphasis mt-2">
            Fits {{ testPattern(pattern) }}% of the {{ sampleNumbers.length }} most recent grant numbers we hold for you
            (e.g. {{ sampleNumbers.slice(0, 3).join(', ') }}).
          </div>
        </div>
      </settings-section>

      <!-- Description -->
      <settings-section title="Description">
        <div class="pa-4">
          <v-textarea v-model="description" variant="outlined" density="compact" rows="3" auto-grow hide-details="auto"
                      :counter="2000" :rules="[(v) => !v || v.length <= 2000 || 'At most 2,000 characters.']"
                      placeholder="A sentence or two about what you fund" />
          <div class="d-flex align-center ga-3 mt-2">
            <v-btn variant="flat" color="primary" :disabled="description.trim() === currentDescription.trim() || saving" @click="saveDescription">Save description</v-btn>
            <span v-if="pendingDescription !== null" class="text-caption text-medium-emphasis">Saved, live in 1–2 days.</span>
          </div>
        </div>
      </settings-section>

      <!-- Other records that are us -->
      <settings-section title="Other records that are you">
        <div class="pa-4">
          <p class="text-body-2 text-medium-emphasis mb-3">
            If OpenAlex has a second record for you, ask us to merge it. OpenAlex staff check every merge request.
          </p>
          <div v-for="m in mergeRequests" :key="m.row.id" class="text-body-2 mb-2">
            <v-icon size="14" color="warning">mdi-clock-outline</v-icon>
            Merge requested: <router-link :to="`/funders/${shortFunderId(m.other)}`">{{ names[shortFunderId(m.other)] || shortFunderId(m.other) }}</router-link>
            into {{ shortFunderId(m.keep) === ctx.funderId.value ? 'this record' : (names[shortFunderId(m.keep)] || shortFunderId(m.keep)) }}
            · {{ stateText({ state: 'adding', row: m.row }) }}
          </div>
          <div class="add-row">
            <funder-autocomplete v-model="mergeOther" placeholder="Find the other record" />
            <v-btn variant="flat" color="primary" :disabled="!mergeOther || saving" @click="requestMerge">Request merge</v-btn>
          </div>
          <div class="text-caption text-medium-emphasis mt-1">We keep this record (it has your ROR ID) and fold the other into it.</div>
        </div>
      </settings-section>
    </template>
  </div>
</template>

<script setup>
// Funder record (oxjob #3033): a funder curator edits the matching layer of their own funder record. Each change is a
// users-api curation on {entity:'funders', entity_id:F}: alternate_names, excluded_names, award_id_patterns (add /
// remove), description (replace), merge_into (add; always on the staff watch list). Name, country and ROR stay
// with ROR (Kyle, 19 Nov 2026).
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { api } from '@/api';
import SettingsSection from '@/components/Settings/SettingsSection.vue';
import SettingsRow from '@/components/Settings/SettingsRow.vue';
import FunderPageHeader from '@/components/FunderView/FunderPageHeader.vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import FunderAutocomplete from '@/components/Grants/FunderAutocomplete.vue';
import { useFunderContext } from '@/grantCuration/useFunderContext';
import { listCurations, postCuration, errorMessage } from '@/grantCuration/usersApi';
import { latestBySlot } from '@/grantCuration/curationState';
import { countOf, serpRoute } from '@/grantCuration/publicApi';
import { shortFunderId, fullId } from '@/grantCuration/ids';

defineOptions({ name: 'FunderRecord' });
useHead({ title: 'Funder record' });

// ROR's form for changes to a record.
const ROR_REQUEST_URL = 'https://curation-request.ror.org/';

const store = useStore();
const ctx = useFunderContext();
const rows = ref([]);
const saving = ref(false);
const names = ref({});

async function loadRows() {
  if (!ctx.funderFull.value) return;
  try {
    const all = await listCurations({ entity: 'funders' });
    rows.value = all.filter((r) => r.entity === 'funders'
      && (r.entity_id === ctx.funderFull.value || (r.property === 'merge_into' && r.value === ctx.funderFull.value)));
  } catch (e) {
    console.warn('funder record: rows failed', e);
  }
}
watch(() => ctx.funderFull.value, loadRows, { immediate: true });

// Curated values of a list property: the latest row per value, unless it was a remove that already applied.
function curated(property) {
  return Object.values(latestBySlot(rows.value, { entity: 'funders', property }))
    .filter((r) => r.entity_id === ctx.funderFull.value)
    .filter((r) => r.action === 'add' || ['pending', 'timed_out'].includes(r.status))
    .map((r) => ({ value: r.value, row: r, state: r.action === 'remove' ? 'removing' : (r.status === 'applied' ? 'applied' : 'adding') }))
    .sort((a, b) => String(a.value).localeCompare(String(b.value)));
}
function stateText(v) {
  if (v.state === 'removing') return 'removing, applies tonight';
  if (v.state === 'applied' || v.row?.status === 'applied') return 'applied';
  return 'saved, applies tonight';
}

const servedVariants = computed(() => (ctx.funder.value?.alternate_titles || []).slice(0, 30));

async function post(property, action, value) {
  saving.value = true;
  try {
    const row = await postCuration({ entity: 'funders', entity_id: ctx.funderFull.value, property, action, value: String(value).trim() });
    if (row?.skipped) store.commit('snackbar', `Nothing to change: ${row.reason || 'already so'}.`);
    else store.commit('snackbar', action === 'remove' ? 'Removed. Applies tonight.' : 'Saved. Applies tonight.');
    await loadRows();
    return true;
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
    return false;
  } finally {
    saving.value = false;
  }
}

function addSimple(property, value) {
  const v = String(value || '').trim();
  if (!v) return;
  post(property, 'add', v);
}

// --- names not to match ---
const excluded = ref('');

// --- name variants with a preview ---
const variant = ref('');
const preview = ref(null);
const previewing = ref(false);

async function previewVariant() {
  const text = variant.value.trim();
  if (!text) return;
  previewing.value = true;
  try {
    const phrase = encodeURIComponent(`"${text.replace(/"/g, '')}"`);
    const totalFilter = `fulltext.search:${phrase}`;
    const unlinkedFilter = `${totalFilter},funders.id:!${ctx.funderId.value}`;
    const [total, unlinked, coll] = await Promise.all([
      countOf('works', totalFilter),
      countOf('works', unlinkedFilter),
      api.get('funders', { search: encodeURIComponent(text), 'per-page': 10, select: 'id,display_name,alternate_titles' }).catch(() => null),
    ]);
    const lower = text.toLowerCase();
    const collisions = (coll?.results || []).filter((f) => shortFunderId(f.id) !== ctx.funderId.value
      && [f.display_name, ...(f.alternate_titles || [])].some((n) => String(n || '').toLowerCase() === lower));
    preview.value = { text, total: total.count, totalApi: total.url, totalFilter, unlinked: unlinked.count, unlinkedApi: unlinked.url, unlinkedFilter, collisions };
  } finally {
    previewing.value = false;
  }
}

async function addVariant() {
  const text = variant.value.trim();
  if (!text) return;
  if (!preview.value || preview.value.text !== text) await previewVariant();
  if (await post('alternate_names', 'add', text)) { variant.value = ''; preview.value = null; }
}

// --- grant-number formats, tested against the numbers we hold ---
const pattern = ref('');
const sampleNumbers = ref([]);
const patternHits = ref({});

function toRegex(p) {
  const s = String(p || '').trim();
  if (s.startsWith('re:')) return new RegExp(s.slice(3));
  // An example: letters stay, digits become \d, the rest is literal.
  const body = s.split('').map((ch) => (/\d/.test(ch) ? '\\d' : /[A-Za-z]/.test(ch) ? ch : `\\${ch}`)).join('');
  return new RegExp(`^${body}$`, 'i');
}
const patternError = computed(() => {
  if (!pattern.value.trim()) return '';
  try { toRegex(pattern.value); return ''; } catch { return "That pattern isn't a valid regular expression."; }
});
function testPattern(p) {
  if (!sampleNumbers.value.length) return 0;
  let re;
  try { re = toRegex(p); } catch { return 0; }
  return Math.round((100 * sampleNumbers.value.filter((n) => re.test(n)).length) / sampleNumbers.value.length);
}
async function loadSample() {
  if (!ctx.funderId.value) return;
  const resp = await api.get('awards', { filter: `funder.id:${ctx.funderId.value}`, sort: 'start_year:desc', 'per-page': 200, select: 'funder_award_id' }).catch(() => null);
  sampleNumbers.value = (resp?.results || []).map((a) => a.funder_award_id).filter(Boolean);
}
watch(() => ctx.funderId.value, loadSample, { immediate: true });
watch([sampleNumbers, rows], () => {
  const out = {};
  curated('award_id_patterns').forEach((v) => { out[v.value] = testPattern(v.value); });
  patternHits.value = out;
});

// --- description ---
const pendingDescription = computed(() => {
  const r = latestBySlot(rows.value, { entity: 'funders', property: 'description' })[`funders|${ctx.funderFull.value}|description`];
  return r && ['pending', 'timed_out'].includes(r.status) ? r.value : null;
});
const currentDescription = computed(() => pendingDescription.value ?? ctx.funder.value?.description ?? '');
const description = ref('');
watch(currentDescription, (v) => { description.value = v || ''; }, { immediate: true });
async function saveDescription() {
  saving.value = true;
  try {
    await postCuration({ entity: 'funders', entity_id: ctx.funderFull.value, property: 'description', action: 'replace', value: description.value.trim() });
    store.commit('snackbar', 'Description saved. Live in 1–2 days.');
    await loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    saving.value = false;
  }
}

// --- merge requests: the other record is merged into this one (CONTRACT.md §3, note of 6 Dec) ---
const mergeOther = ref(null);
const mergeRequests = computed(() => rows.value
  .filter((r) => r.property === 'merge_into' && r.action === 'add' && ['pending', 'timed_out'].includes(r.status))
  .map((r) => ({ row: r, other: r.entity_id === ctx.funderFull.value ? r.value : r.entity_id, keep: r.value })));
watch(mergeRequests, async (list) => {
  const ids = list.flatMap((m) => [shortFunderId(m.other), shortFunderId(m.keep)]).filter((id) => id && !names.value[id]);
  if (!ids.length) return;
  const resp = await api.get('funders', { filter: `openalex:${[...new Set(ids)].join('|')}`, select: 'id,display_name' }).catch(() => null);
  const next = { ...names.value };
  (resp?.results || []).forEach((f) => { next[shortFunderId(f.id)] = f.display_name; });
  names.value = next;
});
async function requestMerge() {
  const other = shortFunderId(mergeOther.value?.id);
  if (!other || other === ctx.funderId.value) {
    store.commit('snackbar', 'Pick a different funder record.');
    return;
  }
  if (!window.confirm(`Ask OpenAlex staff to merge ${mergeOther.value.display_name} (${other}) into this record?`)) return;
  saving.value = true;
  try {
    await postCuration({ entity: 'funders', entity_id: fullId(other), property: 'merge_into', action: 'add', value: ctx.funderFull.value });
    store.commit('snackbar', 'Merge requested. OpenAlex staff will check it.');
    mergeOther.value = null;
    await loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.chip-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.add-row { display: flex; gap: 8px; align-items: flex-start; flex-wrap: wrap; }
.add-row > :first-child { flex: 1 1 260px; }
.preview-box { background: #f7f7f5; border-radius: 6px; padding: 10px 12px; }
.struck { text-decoration: line-through; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
</style>
