<template>
  <div class="work-funding">
    <!-- The two rows as the work page shows them, plus a pencil. -->
    <div class="px-4 pb-1">
      <span class="font-weight-bold mr-1">{{ label('funders.id', funderItems.length) }}:</span>
      <template v-if="funderItems.length">
        <span v-for="(f, i) in funderItems" :key="f.id" class="mr-1">
          <router-link :to="`/funders/${f.short}`" :class="{ 'wf-removed': f.state === 'removed' }">{{ f.display_name }}</router-link><span v-if="f.state" class="wf-state">
            ({{ f.state === 'added' ? 'added' : 'removed' }} · saved, live in 1–2 days)</span>{{ i + 1 < funderItems.length ? ',' : '' }}
        </span>
      </template>
      <span v-else class="text-medium-emphasis">none</span>
      <v-btn icon variant="text" size="x-small" class="wf-pencil" :aria-label="editing ? 'Close funding editor' : 'Edit funders and grants'"
             @click="toggle">
        <v-icon size="16">{{ editing ? 'mdi-close' : 'mdi-pencil-outline' }}</v-icon>
      </v-btn>
    </div>
    <div class="px-4 pb-1">
      <span class="font-weight-bold mr-1">{{ label('awards.id', grantItems.length) }}:</span>
      <template v-if="grantItems.length">
        <span v-for="(g, i) in grantItems" :key="g.id" class="mr-1">
          <router-link :to="`/awards/${g.short}`" :class="{ 'wf-removed': g.state === 'removed' }">{{ g.label }}</router-link><span v-if="g.state" class="wf-state">
            ({{ g.state === 'added' ? 'added' : 'removed' }} · saved, live in 1–2 days)</span>{{ i + 1 < grantItems.length ? ',' : '' }}
        </span>
      </template>
      <span v-else class="text-medium-emphasis">none</span>
      <v-btn icon variant="text" size="x-small" class="wf-pencil" :aria-label="editing ? 'Close funding editor' : 'Edit funders and grants'"
             @click="toggle">
        <v-icon size="16">{{ editing ? 'mdi-close' : 'mdi-pencil-outline' }}</v-icon>
      </v-btn>
    </div>

    <div v-if="editing" class="wf-editor mx-4 my-2">
      <div class="text-body-2 text-medium-emphasis mb-3">
        {{ scopeText }} Changes are saved as you make them and go live in 1–2 days. The latest edit wins.
      </div>

      <div class="wf-section-head">Funders</div>
      <div class="d-flex flex-wrap ga-2 align-center mb-2">
        <v-chip v-for="f in funderItems" :key="'e' + f.id" size="small" variant="outlined"
                :color="f.state === 'added' ? 'success' : (f.state === 'removed' ? 'error' : undefined)">
          <span :class="{ 'wf-removed': f.state === 'removed' }">{{ f.display_name }}</span>
          <span v-if="f.state" class="ml-1 text-medium-emphasis">· {{ f.state }}</span>
          <template #append>
            <v-progress-circular v-if="funders.isBusy(work.id, f.short)" indeterminate size="12" width="1" class="ml-1" />
            <v-btn v-else-if="f.state" size="x-small" variant="text" class="ml-1 px-1" @click="undoFunder(f)">Undo</v-btn>
            <v-btn v-else-if="canTouchFunder(f.short)" icon="mdi-close" size="x-small" variant="text" density="compact" class="ml-1"
                   :aria-label="`Remove ${f.display_name}`" @click="removeFunder(f)" />
          </template>
        </v-chip>
        <span v-if="!funderItems.length" class="text-body-2 text-medium-emphasis">No funder yet.</span>
      </div>
      <div class="wf-add">
        <v-select v-if="mode === 'funder'" v-model="pickedFunder" :items="ownFunders" item-title="display_name" item-value="id"
                  return-object label="Add your funder" variant="outlined" density="compact" hide-details clearable />
        <funder-autocomplete v-else v-model="pickedFunder" placeholder="Add funder: search, e.g. National Science Foundation" />
        <v-btn size="small" variant="flat" color="primary" :disabled="!pickedFunder" @click="addFunder">Add funder</v-btn>
      </div>

      <div class="wf-section-head mt-4">Grants</div>
      <div class="d-flex flex-wrap ga-2 align-center mb-2">
        <v-chip v-for="g in grantItems" :key="'e' + g.id" size="small" variant="outlined"
                :color="g.state === 'added' ? 'success' : (g.state === 'removed' ? 'error' : undefined)">
          <span :class="{ 'wf-removed': g.state === 'removed' }">{{ g.label }}</span>
          <span v-if="g.funderName" class="ml-1 text-medium-emphasis">· {{ g.funderName }}</span>
          <span v-if="g.state" class="ml-1 text-medium-emphasis">· {{ g.state }}</span>
          <template #append>
            <v-progress-circular v-if="awards.isBusy(work.id, g.short)" indeterminate size="12" width="1" class="ml-1" />
            <v-btn v-else-if="g.state" size="x-small" variant="text" class="ml-1 px-1" @click="undoGrant(g)">Undo</v-btn>
            <v-btn v-else-if="canTouchFunder(g.funderShort)" icon="mdi-close" size="x-small" variant="text" density="compact" class="ml-1"
                   :aria-label="`Remove grant ${g.label}`" @click="removeGrant(g)" />
          </template>
        </v-chip>
        <span v-if="!grantItems.length" class="text-body-2 text-medium-emphasis">No grant yet.</span>
      </div>
      <div class="wf-add mb-1">
        <v-select v-model="grantFunder" :items="grantFunderOptions" item-title="display_name" item-value="short"
                  label="Grants from" variant="outlined" density="compact" hide-details class="wf-grant-funder" />
      </div>
      <award-search v-if="grantFunder" :key="grantFunder" :fixed-funder="grantFunder">
        <template #default="{ award }">
          <v-chip v-if="hasGrant(award)" size="small" variant="outlined" color="success">On this work</v-chip>
          <v-btn v-else size="small" variant="flat" color="primary" :loading="awards.isBusy(work.id, award.id)" @click="addGrant(award)">Add</v-btn>
        </template>
      </award-search>
      <div v-else class="text-caption text-medium-emphasis">Pick a funder to search its grants.</div>

      <div v-if="evidence" class="wf-evidence mt-4">
        <div class="wf-section-head">Funding text on this work</div>
        <div class="text-body-2">{{ evidence }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
// The pencil on a work page's Funders and Grants rows (pathway B, oxjob #3033). Shown only to a signed-in person who
// may edit this work's funding: a claim owner on the byline, a funder curator (their own funder and grants only), or
// staff, during the grant curation beta. Same users-api calls as Settings › Grant reporting:
// {entity:'works', entity_id:W, property:'funders'|'awards', action:'add'|'remove', value:F|G}.
import { ref, computed, onMounted, watch } from 'vue';
import { useStore } from 'vuex';
import filters from '@/filters';
import { api } from '@/api';
import { getFacetConfig } from '@/facetConfigUtils';
import { useFundingCurations } from '@/composables/useFundingCurations';
import { AWARDS_PROPERTY, FUNDERS_PROPERTY } from '@/composables/fundingCurations';
import { listCurations } from '@/grantCuration/usersApi';
import { shortFunderId, shortAwardId, shortWorkId } from '@/grantCuration/ids';
import FunderAutocomplete from '@/components/Grants/FunderAutocomplete.vue';
import AwardSearch from '@/components/Grants/AwardSearch.vue';

defineOptions({ name: 'WorkFundingRows' });
const props = defineProps({
  work: { type: Object, required: true },
  // 'author' (claim owner on the byline), 'funder' (funder curator: own F and G only) or 'staff'.
  mode: { type: String, default: 'author' },
  // The funder curator's funder ids (full URLs).
  ownFunderIds: { type: Array, default: () => [] },
});
const store = useStore();

// One read of the rows on this work serves both properties (GET /curations?q=W… is the caller's visible rows).
let rowsPromise = null;
const fetchRows = () => {
  if (!rowsPromise) rowsPromise = listCurations({ q: shortWorkId(props.work.id) }, { maxPages: 3 }).finally(() => { setTimeout(() => { rowsPromise = null; }, 0); });
  return rowsPromise;
};
const funders = useFundingCurations(FUNDERS_PROPERTY, fetchRows);
const awards = useFundingCurations(AWARDS_PROPERTY, fetchRows);
const editing = ref(false);
const names = ref({}); // F/G short -> {display_name, funder_award_id, funderShort}
const pickedFunder = ref(null);
const grantFunder = ref('');

const label = (key, n) => {
  const name = getFacetConfig('works', key)?.displayName || (key === 'funders.id' ? 'funder' : 'award');
  return filters.pluralize(filters.capitalize(name), n > 1 ? 2 : 1);
};

const ownShort = computed(() => props.ownFunderIds.map(shortFunderId));
const canTouchFunder = (fShort) => props.mode !== 'funder' || ownShort.value.includes(fShort);
const scopeText = computed(() => (props.mode === 'funder'
  ? 'You can add or remove your own funder and its grants on any work.'
  : 'Fix who funded this work: remove what is wrong, add what is missing.'));

const funderItems = computed(() => {
  const served = (props.work.funders || []).map((f) => {
    const short = shortFunderId(f.id);
    const c = funders.changeFor(props.work.id, short);
    return { id: f.id, short, display_name: f.display_name, state: c?.action === 'remove' ? 'removed' : '' };
  });
  const have = new Set(served.map((f) => f.short));
  const adds = funders.changes.value.filter((c) => c.action === 'add' && c.work === shortWorkId(props.work.id) && !have.has(c.value))
    .map((c) => ({ id: c.value, short: c.value, display_name: names.value[c.value]?.display_name || c.extra?.display_name || c.value, state: 'added' }));
  return [...served, ...adds];
});

const grantItems = computed(() => {
  const served = (props.work.awards || []).map((a) => {
    const short = shortAwardId(a.id);
    const c = awards.changeFor(props.work.id, short);
    return { id: a.id, short, label: a.funder_award_id || a.display_name || short, funderShort: shortFunderId(a.funder_id),
      funderName: a.funder_display_name, state: c?.action === 'remove' ? 'removed' : '' };
  });
  const have = new Set(served.map((g) => g.short));
  const adds = awards.changes.value.filter((c) => c.action === 'add' && c.work === shortWorkId(props.work.id) && !have.has(c.value))
    .map((c) => {
      const n = names.value[c.value] || c.extra || {};
      return { id: c.value, short: c.value, label: n.funder_award_id || c.value, funderShort: n.funderShort || shortFunderId(n.funder?.id),
        funderName: n.funderName || n.funder?.display_name, state: 'added' };
    });
  return [...served, ...adds];
});

const hasGrant = (a) => grantItems.value.some((g) => g.short === shortAwardId(a.id) && g.state !== 'removed');

// Funders to search grants from: the curator's own; for others, the work's funders plus any picked here.
const ownFunders = ref([]);
const grantFunderOptions = computed(() => {
  if (props.mode === 'funder') return ownFunders.value.map((f) => ({ short: shortFunderId(f.id), display_name: f.display_name }));
  const seen = new Set();
  return funderItems.value.filter((f) => f.state !== 'removed' && !seen.has(f.short) && seen.add(f.short))
    .map((f) => ({ short: f.short, display_name: f.display_name }));
});
watch(grantFunderOptions, (opts) => {
  if (!grantFunder.value && opts.length) grantFunder.value = opts[0].short;
}, { immediate: true });

// Acknowledgement text as evidence (#2090), where the work record carries it.
const evidence = computed(() => props.work.funding_text || props.work.acknowledgements || props.work.acknowledgement_text || '');

async function loadOwnFunders() {
  if (props.mode !== 'funder' || !ownShort.value.length) return;
  const resp = await api.get('funders', { filter: `openalex:${ownShort.value.join('|')}`, select: 'id,display_name', 'per-page': 50 }).catch(() => null);
  ownFunders.value = resp?.results || [];
}

async function nameUnknown() {
  const ids = [...funders.changes.value, ...awards.changes.value].filter((c) => c.action === 'add' && !names.value[c.value]).map((c) => c.value);
  const fs = ids.filter((i) => i.startsWith('F'));
  const gs = ids.filter((i) => i.startsWith('G'));
  const next = { ...names.value };
  if (fs.length) {
    const r = await api.get('funders', { filter: `openalex:${fs.join('|')}`, select: 'id,display_name', 'per-page': 50 }).catch(() => null);
    (r?.results || []).forEach((f) => { next[shortFunderId(f.id)] = { display_name: f.display_name }; });
  }
  if (gs.length) {
    const r = await api.get('awards', { filter: `id:${gs.join('|')}`, select: 'id,funder_award_id,funder', 'per-page': 50 }).catch(() => null);
    (r?.results || []).forEach((a) => {
      next[shortAwardId(a.id)] = { funder_award_id: a.funder_award_id, funderShort: shortFunderId(a.funder?.id), funderName: a.funder?.display_name };
    });
  }
  names.value = next;
}

function toggle() {
  editing.value = !editing.value;
}

async function addFunder() {
  const f = pickedFunder.value;
  if (!f) return;
  const short = shortFunderId(f.id);
  if (funderItems.value.some((x) => x.short === short && x.state !== 'removed')) {
    store.commit('snackbar', `${f.display_name} is already listed.`);
    return;
  }
  names.value = { ...names.value, [short]: { display_name: f.display_name } };
  const ok = await funders.change(props.work.id, short, 'add', { done: `Added ${f.display_name}. Saved, live in 1–2 days.`, extra: { display_name: f.display_name } });
  if (ok) { pickedFunder.value = null; grantFunder.value = short; }
}

function removeFunder(f) {
  const n = grantItems.value.filter((g) => g.funderShort === f.short && g.state !== 'removed').length;
  const extra = n ? ` Its ${n === 1 ? 'grant' : `${n} grants`} on this work go too.` : '';
  if (!window.confirm(`Remove ${f.display_name} as a funder of this work?${extra}`)) return;
  funders.change(props.work.id, f.short, 'remove', { done: `Removed ${f.display_name}. Saved, live in 1–2 days.` });
}

const undoFunder = (f) => funders.undo(props.work.id, f.short, {
  done: { remove: `Undone: ${f.display_name} stays a funder.`, add: `Undone: ${f.display_name} won't be listed.` },
});

function addGrant(a) {
  names.value = { ...names.value, [shortAwardId(a.id)]: { funder_award_id: a.funder_award_id, funderShort: shortFunderId(a.funder?.id), funderName: a.funder?.display_name } };
  awards.change(props.work.id, shortAwardId(a.id), 'add', { done: `Added grant ${a.funder_award_id}. Saved, live in 1–2 days.`, extra: a });
}

const removeGrant = (g) => awards.change(props.work.id, g.short, 'remove', { done: `Removed grant ${g.label}. Saved, live in 1–2 days.` });
const undoGrant = (g) => awards.undo(props.work.id, g.short, {
  done: { remove: 'Undone: the grant stays on this work.', add: "Undone: the grant won't be added." },
});

onMounted(async () => {
  await Promise.all([funders.reconcile(), awards.reconcile(), loadOwnFunders()]);
  nameUnknown();
});
</script>

<style scoped>
.wf-pencil { opacity: 0.5; margin-left: 2px; }
.wf-pencil:hover, .wf-pencil:focus-visible { opacity: 1; }
.wf-removed { text-decoration: line-through; opacity: 0.6; }
.wf-state { color: #9a6700; font-size: 0.9em; }
.wf-editor { border: 1px solid #e5e5e5; border-radius: 8px; padding: 14px 16px; background: #fcfcfb; }
.wf-section-head { font-size: 12px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; color: #5c5c5c; margin-bottom: 6px; }
.wf-add { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; max-width: 560px; }
.wf-add > :first-child { flex: 1 1 260px; }
.wf-grant-funder { max-width: 360px; }
.wf-evidence { border-left: 3px solid #e0e0e0; padding-left: 10px; }
/* Long funder names and grant numbers wrap inside their chips on a phone instead of running off the card. */
.wf-editor :deep(.v-chip) { height: auto; min-height: 24px; max-width: 100%; }
.wf-editor :deep(.v-chip__content) { white-space: normal; overflow-wrap: anywhere; padding: 2px 0; }
</style>
