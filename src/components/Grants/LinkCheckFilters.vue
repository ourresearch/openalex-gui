<template>
  <div v-if="items.length > 1" class="lcf">
    <v-select v-if="showFunder" :model-value="modelValue.funder" :items="opts.funders" :item-title="withCount" item-value="value"
              variant="outlined" density="compact" hide-details clearable label="Funder" class="lcf-sel" data-test="filter-funder"
              @update:model-value="set('funder', $event)" />
    <v-select v-if="showGrant" :model-value="modelValue.grant" :items="opts.grants" :item-title="withCount" item-value="value"
              variant="outlined" density="compact" hide-details clearable label="Grant" class="lcf-sel" data-test="filter-grant"
              @update:model-value="set('grant', $event)" />
    <v-select :model-value="modelValue.level" :items="opts.levels" :item-title="withCount" item-value="value"
              variant="outlined" density="compact" hide-details clearable label="Likelihood" class="lcf-sel" data-test="filter-level"
              @update:model-value="set('level', $event)" />
    <div v-if="active" class="lcf-status text-caption text-medium-emphasis">
      {{ shown }} of {{ items.length }} ·
      <a href="#" @click.prevent="$emit('update:modelValue', { ...EMPTY_FILTERS })">Clear filters</a>
    </div>
  </div>
</template>

<script setup>
// Funder / grant / likelihood filters over a list of link checks (oxjob #3033). Logic: src/grantCuration/linkFilters.js.
// A funder or grant select shows only when there are two or more to pick from (or one is picked).
import { computed } from 'vue';
import { filterOptions, filterSuggestions, activeFilterCount, withCount, EMPTY_FILTERS, FLAG_LEVELS } from '@/grantCuration/linkFilters';

defineOptions({ name: 'LinkCheckFilters' });
const props = defineProps({
  items: { type: Array, default: () => [] },
  modelValue: { type: Object, default: () => ({ ...EMPTY_FILTERS }) },
  levels: { type: Array, default: () => FLAG_LEVELS },
});
const emit = defineEmits(['update:modelValue']);

const opts = computed(() => filterOptions(props.items, props.modelValue, props.levels));
const allOpts = computed(() => filterOptions(props.items, EMPTY_FILTERS, props.levels));
const showFunder = computed(() => allOpts.value.funders.length > 1 || !!props.modelValue.funder);
const showGrant = computed(() => allOpts.value.grants.length > 1 || !!props.modelValue.grant);
const active = computed(() => activeFilterCount(props.modelValue) > 0);
const shown = computed(() => filterSuggestions(props.items, props.modelValue).length);

function set(key, value) {
  const next = { ...props.modelValue, [key]: value ?? null };
  // A new funder drops a picked grant that isn't one of its grants.
  if (key === 'funder' && next.grant && value) {
    const left = filterOptions(props.items, { ...next, grant: null }, props.levels).grants;
    if (!left.some((g) => g.value === next.grant)) next.grant = null;
  }
  emit('update:modelValue', next);
}
</script>

<style scoped>
.lcf { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.lcf-sel { flex: 1 1 180px; min-width: 0; max-width: 280px; }
.lcf-status { flex: 1 0 100%; }
@media (max-width: 600px) {
  .lcf-sel { flex: 1 1 100%; max-width: none; }
}
</style>
