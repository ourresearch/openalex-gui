<template>
  <div class="fs mb-6">
    <div class="d-flex align-center ga-2 mb-1">
      <span class="fs-title">Suggestions from the public data</span>
      <v-chip size="x-small" variant="outlined" color="warning">Alpha</v-chip>
    </div>
    <div class="fs-hint mb-3">
      Worked out now from OpenAlex and the publishers' funding records, while our nightly checks are switched off.
    </div>
    <div v-if="loading" class="pa-4 text-center"><v-progress-circular indeterminate size="20" width="2" color="grey" /></div>
    <template v-else-if="res">
      <div class="fs-sub">Links to you that look wrong <span class="fs-count">{{ openFlags.length }}</span></div>
      <div class="fs-hint mb-2">From your {{ res.sampled }} most recent linked works ({{ res.depositsRead }} with a publisher funding record read).</div>
      <link-check-filters v-model="filters" :items="openFlags" :levels="FLAG_LEVELS" />
      <div v-if="!openFlags.length" class="fs-empty">Nothing looks wrong in this sample.</div>
      <div v-else-if="!shownFlags.length" class="fs-empty">None match these filters.</div>
      <div v-for="s in pagedFlags" :key="s.key" class="fs-row">
        <div class="flex-grow-1 min-w-0 text-body-2">
          <v-chip size="x-small" variant="flat" :color="s.strong ? 'error' : 'warning'" class="mr-1">{{ s.strong ? 'Likely wrong' : 'Worth a check' }}</v-chip>
          <span v-if="s.kind === 'award'" class="mono">{{ s.name }}</span> on
          <router-link :to="`/works/${shortWorkId(s.work.id)}`">{{ s.work.display_name || shortWorkId(s.work.id) }}</router-link>
          <span class="text-medium-emphasis"> · {{ s.work.publication_year }}</span>
          <div>
            <a href="#" class="fs-why" :aria-expanded="expanded.has(s.key)" @click.prevent="toggle(s)">
              {{ expanded.has(s.key) ? 'Hide why' : `Why? (${s.reasons.length})` }}
            </a>
          </div>
          <ul v-if="expanded.has(s.key)" class="fs-reasons"><li v-for="(r, i) in s.reasons" :key="i">{{ r }}</li></ul>
        </div>
        <template v-if="cur(s).changeFor(s.work.id, s.id)?.action === 'remove'">
          <v-chip size="small" variant="outlined" color="success">Removed</v-chip>
          <v-btn size="small" variant="text" :loading="cur(s).isBusy(s.work.id, s.id)" @click="undo(s)">Undo</v-btn>
        </template>
        <v-btn v-else size="small" variant="outlined" :loading="cur(s).isBusy(s.work.id, s.id)" @click="remove(s)">
          Remove link
        </v-btn>
      </div>

      <div v-if="shownFlags.length > pagedFlags.length" class="fs-hint mt-2">
        Showing {{ pagedFlags.length }} of {{ shownFlags.length }} ·
        <a href="#" @click.prevent="limit += PAGE_SIZE">Show {{ Math.min(PAGE_SIZE, shownFlags.length - pagedFlags.length) }} more</a>
      </div>

      <div class="fs-sub mt-4">Other records that may be you <span class="fs-count">{{ res.lookalikes.length }}</span></div>
      <div class="fs-hint mb-2">Grants and works filed under another OpenAlex funder record. Ask us to merge it into yours.</div>
      <div v-if="!res.lookalikes.length" class="fs-empty">None found.</div>
      <div v-for="l in res.lookalikes" :key="l.id" class="fs-row">
        <div class="flex-grow-1 min-w-0 text-body-2">
          <router-link :to="`/funders/${l.id}`">{{ l.funder.display_name }}</router-link>
          <span class="mono text-medium-emphasis"> · {{ l.id }}</span>
          <span v-if="l.awardsCount !== null" class="text-medium-emphasis"> · {{ fmt(l.awardsCount) }} grants</span>
          <span v-if="l.funder.works_count" class="text-medium-emphasis"> · {{ fmt(l.funder.works_count) }} works</span>
          <ul class="fs-reasons"><li v-for="(r, i) in l.reasons" :key="i">{{ r }}</li></ul>
        </div>
        <v-btn size="small" variant="outlined" :to="{ path: '/settings/funder-record', query: { funder: res.F } }">Request merge</v-btn>
      </div>

      <div class="fs-sub mt-4">Works that name you with no grant</div>
      <div class="text-body-2">
        <router-link :to="serpRoute('works', res.noGrantFilter)">{{ fmt(res.worksNoGrant) }}</router-link>
        of {{ fmt(res.worksTotal) }} works that name you have no grant number at all.
        Researchers can add theirs; you can add links on the Links page.
      </div>
    </template>
  </div>
</template>

<script setup>
// Funder view › Inbox, alpha section (oxjob #3033): funder-side suggestions computed in the browser
// (src/grantCuration/funderChecks.js). Removing a link writes the existing works curation
// {entity:'works', entity_id:W, property:'funders'|'awards', action:'remove', value:F|G}, as on the Links page.
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { gatherFunderChecks } from '@/grantCuration/funderChecks';
import { serpRoute, fmt } from '@/grantCuration/publicApi';
import { useFundingCurations } from '@/composables/useFundingCurations';
import { FUNDERS_PROPERTY, AWARDS_PROPERTY, shortWorkId } from '@/composables/fundingCurations';
import { filterSuggestions, FLAG_LEVELS, EMPTY_FILTERS, PAGE_SIZE } from '@/grantCuration/linkFilters';
import LinkCheckFilters from '@/components/Grants/LinkCheckFilters.vue';

defineOptions({ name: 'FunderSuggestions' });
const props = defineProps({ funder: { type: Object, default: null } });
const store = useStore();
const fetchRows = () => store.dispatch('user/fetchMyWorkCurations');
const funderCur = useFundingCurations(FUNDERS_PROPERTY, fetchRows);
const awardCur = useFundingCurations(AWARDS_PROPERTY, fetchRows);
const cur = (s) => (s.kind === 'award' ? awardCur : funderCur);

const loading = ref(false);
const res = ref(null);
const openFlags = computed(() => (res.value?.flags || []).map((s) => ({ ...s, key: `${s.kind}|${shortWorkId(s.work.id)}|${s.id}` })));

// Grant and likelihood filters (the funder filter hides itself: every link here is to this funder), a page at a
// time, reasons behind "Why?" (oxjob #3033).
const filters = ref({ ...EMPTY_FILTERS });
const limit = ref(PAGE_SIZE);
const shownFlags = computed(() => filterSuggestions(openFlags.value, filters.value));
const pagedFlags = computed(() => shownFlags.value.slice(0, limit.value));
watch(filters, () => { limit.value = PAGE_SIZE; });
const expanded = ref(new Set());
const toggle = (s) => {
  const next = new Set(expanded.value);
  if (!next.delete(s.key)) next.add(s.key);
  expanded.value = next;
};

const remove = (s) => cur(s).change(s.work.id, s.id, 'remove', { done: 'Link removed. Live in 1–2 days.' });
const undo = (s) => cur(s).undo(s.work.id, s.id, { done: { remove: 'Undone: the link stays.' } });

async function load() {
  if (!props.funder?.id) return;
  loading.value = true;
  try {
    res.value = await gatherFunderChecks(props.funder);
    filters.value = { ...EMPTY_FILTERS };
  } catch (e) {
    console.warn('funder suggestions failed', e);
    res.value = null;
  } finally {
    loading.value = false;
  }
}
watch(() => props.funder?.id, load, { immediate: true });
funderCur.reconcile();
awardCur.reconcile();
</script>

<style scoped>
.fs { border: 1px solid #e5e5e5; border-radius: 8px; padding: 14px 16px; background: #fcfcfb; }
.fs-title { font-weight: 700; }
.fs-sub { font-size: 13px; font-weight: 700; color: #444; }
.fs-count { display: inline-block; min-width: 18px; padding: 0 6px; margin-left: 4px; border-radius: 9px; background: #eee; text-align: center; font-size: 12px; }
.fs-hint { font-size: 13px; color: #666; }
.fs-empty { font-size: 13px; color: #888; padding: 4px 0; }
.fs-row { display: flex; gap: 8px; align-items: flex-start; padding: 8px 0; border-bottom: 1px solid rgba(0, 0, 0, 0.06); flex-wrap: wrap; }
.fs-why { font-size: 12px; color: #555; text-decoration: none; }
.fs-why:hover { text-decoration: underline; }
.fs-reasons { margin: 4px 0 0 18px; font-size: 12.5px; color: #555; }
.mono { font-family: ui-monospace, Menlo, monospace; font-size: 12.5px; }
</style>
