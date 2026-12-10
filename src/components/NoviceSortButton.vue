<template>
  <!-- The legacy interface's sort menu (ExpertSerp, Settings > Labs > legacy UI). The new
       results pages use SortMenu, bound to the query (oxjob #1658). Hidden on a semantic search, which
       has one order, closest by meaning first; the API refuses any other (oxjob #2003). -->
  <v-menu v-if="!isSemanticSearch">
    <template v-slot:activator="{ props }">
      <v-btn v-bind="props" icon variant="text" size="small">
        <v-icon color="grey-darken-1">mdi-sort-ascending</v-icon>
      </v-btn>
    </template>
    <v-list density="compact">
      <v-list-subheader>Sort by:</v-list-subheader>
      <v-divider />
      <v-list-item
        v-for="option in sortOptions"
        :key="option.key"
        @click="url.setSort(option.key)"
      >
        <v-list-item-title>{{ option.displayName }}</v-list-item-title>
        <template #append>
          <v-icon v-if="selectedSort === option.key">mdi-check</v-icon>
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { url } from '@/url';
import { facetConfigs } from '@/facetConfigs';

defineOptions({ name: 'NoviceSortButton' });

const route = useRoute();
const store = useStore();

const entityType = computed(() => store.getters.entityType);
const selectedSort = computed(() => url.getSort(route));
const isSemanticSearch = computed(() => !!route.query['search.semantic']);

// Entity-specific sort options. If an entry is present here, it overrides
// the facetConfigs-driven defaults so we can control collection + set for a page.
const entitySortOverrides = {
  // oxjob #3263
  'clinical-trials': [
    { key: 'cited_by_count', displayName: 'Cited by' },
    { key: 'start_year', displayName: 'Start year' },
    { key: 'enrollment', displayName: 'Enrollment' },
    { key: 'results_works_count', displayName: 'Results works' },
    { key: 'registration_year', displayName: 'Registration year' },
  ],
  awards: [
    { key: 'start_year', displayName: 'Start year' },
    { key: 'funded_outputs_count', displayName: 'Funded outputs' },
    { key: 'amount', displayName: 'Amount' },
  ],
};

function titleCase(str) {
  return str.replace(/\b\w/g, c => c.toUpperCase());
}

const sortOptions = computed(() => {
  const opts = [];
  if (url.isSearchFilterApplied(route)) {
    opts.push({ key: 'relevance_score', displayName: 'Relevance' });
  }

  const override = entitySortOverrides[entityType.value];
  if (override) {
    opts.push(...override);
    return opts;
  }

  // Default: pull sort-popular options from facetConfigs for this entity
  const fromConfigs = facetConfigs(entityType.value)
    .filter(c => c.actionsPopular?.includes('sort'))
    .map(c => ({ key: c.key, displayName: titleCase(c.displayName) }));

  if (fromConfigs.length) {
    opts.push(...fromConfigs);
  } else {
    // Fallback for works (and anything that didn't yield configs)
    opts.push({ key: 'cited_by_count', displayName: 'Citation count' });
    opts.push({ key: 'publication_year', displayName: 'Date' });
  }

  return opts;
});
</script>
