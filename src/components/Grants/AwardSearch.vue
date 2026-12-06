<template>
  <div>
    <div class="award-search-bar">
      <v-text-field
        v-model="query"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        prepend-inner-icon="mdi-magnify"
        :placeholder="placeholder"
        class="award-search-q"
        @keyup.enter="search"
        @click:clear="results = []; searched = false"
      />
      <funder-autocomplete v-if="!fixedFunder" v-model="funder" placeholder="Any funder" class="award-search-funder" />
      <v-btn variant="flat" color="primary" :loading="loading" @click="search">Search</v-btn>
    </div>
    <div v-if="searched && !loading" class="mt-3">
      <v-card v-if="results.length" variant="outlined" class="rounded-o award-results">
        <div v-for="a in results" :key="a.id" class="award-result">
          <div class="award-result-main">
            <div class="text-caption text-medium-emphasis">
              {{ a.funder?.display_name }}<span v-if="a.funder_scheme"> · {{ a.funder_scheme }}</span>
            </div>
            <router-link :to="`/awards/${shortAwardId(a.id)}`" class="text-body-2 font-weight-bold award-result-title" target="_blank">
              {{ a.display_name || a.funder_award_id }}
            </router-link>
            <div class="text-caption text-medium-emphasis">
              {{ a.funder_award_id }}<span v-if="grantDates(a)"> · {{ grantDates(a) }}</span><span v-if="leadName(a)"> · {{ leadName(a) }}</span>
            </div>
          </div>
          <div class="award-result-aside"><slot :award="a" /></div>
        </div>
      </v-card>
      <div v-else class="text-body-2 text-medium-emphasis">
        No grant matches. Grant numbers match only in full, as the funder writes them (e.g. "ABC-2024-00123").
        <slot name="none" />
      </div>
    </div>
  </div>
</template>

<script setup>
// Find a grant by number or title, optionally within one funder (oxjob #3033). The slot gets each award for its action.
import { ref, computed } from 'vue';
import { api } from '@/api';
import FunderAutocomplete from '@/components/Grants/FunderAutocomplete.vue';
import { shortAwardId, shortFunderId } from '@/grantCuration/ids';
import { grantDates } from '@/views/Settings/grantFormat';

defineOptions({ name: 'AwardSearch' });
const props = defineProps({
  // Search only this funder's grants (short id), or, with `excludeFunder`, everyone else's.
  fixedFunder: { type: String, default: '' },
  excludeFunder: { type: Boolean, default: false },
  placeholder: { type: String, default: 'Full grant number, or words from the title' },
});
const emit = defineEmits(['results']);

const query = ref('');
const funder = ref(null);
const results = ref([]);
const loading = ref(false);
const searched = ref(false);

const SELECT = 'id,display_name,funder,funder_award_id,funder_scheme,start_date,end_date,start_year,end_year,lead_investigator,amount,currency,funded_outputs_count';
const funderFilter = computed(() => {
  const f = props.fixedFunder || shortFunderId(funder.value?.id);
  if (!f) return '';
  return props.excludeFunder ? `funder.id:!${f}` : `funder.id:${f}`;
});
const leadName = (a) => [a.lead_investigator?.given_name, a.lead_investigator?.family_name].filter(Boolean).join(' ');

// A grant number has digits and no spaces ("222566/Z/21/Z", "R01-CA123"): look it up exactly first.
const looksLikeNumber = (q) => /\d/.test(q) && !/\s/.test(q);

async function search() {
  const q = (query.value || '').trim();
  if (!q) return;
  loading.value = true;
  try {
    const filters = funderFilter.value ? [funderFilter.value] : [];
    let rows = [];
    if (looksLikeNumber(q)) {
      const exact = await api.get('awards', {
        filter: [...filters, `funder_award_id:${encodeURIComponent(q)}`].join(','), 'per-page': 25, select: SELECT,
      }).catch(() => null);
      rows = exact?.results || [];
    }
    if (rows.length < 5) {
      const params = { search: encodeURIComponent(q), 'per-page': 25, select: SELECT };
      if (filters.length) params.filter = filters.join(',');
      const resp = await api.get('awards', params).catch(() => null);
      const seen = new Set(rows.map((r) => r.id));
      rows = [...rows, ...(resp?.results || []).filter((r) => !seen.has(r.id))];
    }
    results.value = rows.slice(0, 25);
    emit('results', results.value);
  } finally {
    loading.value = false;
    searched.value = true;
  }
}

defineExpose({ search, query });
</script>

<style scoped>
.award-search-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.award-search-q { flex: 2 1 220px; }
.award-search-funder { flex: 1 1 200px; }
.award-results { background: #fff; overflow: hidden; }
.award-result { display: flex; gap: 12px; align-items: center; padding: 10px 14px; border-top: 1px solid rgba(0, 0, 0, .06); }
.award-result:first-child { border-top: none; }
.award-result-main { flex: 1; min-width: 0; }
.award-result-title { color: inherit; text-decoration: none; display: block; line-height: 1.35; }
.award-result-title:hover { text-decoration: underline; }
.award-result-aside { flex: none; }
@media (max-width: 600px) {
  .award-result { flex-direction: column; align-items: flex-start; }
}
</style>
