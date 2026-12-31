<template>
  <div v-if="data">
    <template
      v-for="(filterKey, i) in rowsToShow"
    >
      <template v-if="filterKey === null">
        <v-divider :key="'divider-'+i" class="ma-3" />
        <!-- Optional injection point for the drawer's stats block, which sits
             between the first metadata chunk (year..language) and everything
             below it (topic..). Fires once, right after the first null divider. -->
        <slot v-if="i === firstDividerIndex" name="after-first-divider" />
      </template>
      <!-- #1689: the DOI as text (search engines and AI fetchers read the server
           render), linked to its resolver. -->
      <div v-else-if="filterKey === 'doi' && type === 'works'" :key="'data-doi'" class="px-4 pb-1">
        <span class="font-weight-bold">DOI:</span> <a :href="doiUrl" target="_blank">
          {{ doi }}
          <v-icon size="x-small" class="ml-1">mdi-open-in-new</v-icon>
        </a>
      </div>
      <!-- oxjob #2177: the arXiv id, the same way. -->
      <div v-else-if="filterKey === 'ids.arxiv' && type === 'works'" :key="'data-arxiv'" class="px-4 pb-1">
        <span class="font-weight-bold">arXiv ID:</span> <a :href="data.ids.arxiv" target="_blank">
          {{ arxivId }}
          <v-icon size="x-small" class="ml-1">mdi-open-in-new</v-icon>
        </a>
      </div>
      <!-- oxjob #3033: someone who may edit this work's funding gets the Funders and Grants rows with a pencil
           (WorkFundingRows, loaded on demand); everyone else gets the plain rows below. -->
      <work-funding-rows
        v-else-if="fundingMode && filterKey === 'funders.id'"
        :key="'data-funding-' + filterKey"
        :work="data"
        :mode="fundingMode"
        :own-funder-ids="fundingCtx.ownFunderIds.value"
      />
      <template v-else-if="fundingMode && filterKey === 'awards.id'" />
      <!-- #2540: "N reviews" and the list, from the review links. -->
      <div v-else-if="filterKey === 'reviews'" :key="'data-' + filterKey" class="px-4 pb-1">
        <work-reviews v-if="hasReviews(data)" :key="data.id" :work="data" />
        <!-- #2481: an AI review that showed here and was withdrawn. -->
        <div v-if="withdrawnNote" class="text-medium-emphasis">{{ withdrawnNote }}</div>
      </div>
      <entity-datum-row
        v-else
        :key="'data-'+filterKey"
        :filter-key="filterKey"
        :data="data"
        :type="type"
        :show-missing="type === 'locations'"
        class="px-4 pb-1"
      />
    </template>
    <!-- Every entity page ends with the entity's own OpenAlex ID. Rendered
         directly (not via entity-datum-row) because it needs no facet config:
         it's the same row for all entity types. Short display form: native
         entities are self-namespacing (W123), external ones keep their
         namespace (sdgs/2). -->
    <div v-if="openAlexIdShort" class="px-4 pb-1">
      <span class="font-weight-bold">OpenAlex ID:</span> <span>{{ openAlexIdShort }}</span>
    </div>
  </div>
</template>


<script setup>
import { computed, defineAsyncComponent, inject } from 'vue';
import { getEntityConfig } from '@/entityConfigs';
import { worksTrialFieldsVisible } from '@/featureFlags';
import { getFacetConfig } from '@/facetConfigUtils';
import EntityDatumRow from '@/components/Entity/EntityDatumRow.vue';
import * as openalexId from '@/openalexId';
import { bareArxivId, bareDoi } from '@/seo/recordHead.mjs';
import { hasReviews } from '@/workReviews';
import { withdrawnReviewNote } from '@/withdrawnReviews';
// Loaded on demand: only works with reviews render it (about 1.3M of them).
const WorkReviews = defineAsyncComponent(() => import('@/components/Entity/WorkReviews.vue'));
// Only people who may edit a work's funding ever load it (oxjob #3033).
const WorkFundingRows = defineAsyncComponent(() => import('@/components/Grants/WorkFundingRows.vue'));

defineOptions({ name: 'EntityNew' });

const props = defineProps({
  data: Object,
  type: String
});

const type = computed(() => props.type || openalexId.getEntityType(props.data?.id));
// EntityPage provides it on work pages (oxjob #3033); null elsewhere (the drawer, locations, other entities).
const fundingCtx = inject('workFundingCuration', null);
const fundingMode = computed(() => (type.value === 'works' ? fundingCtx?.mode?.value || null : null));
const withdrawnNote = computed(() => withdrawnReviewNote(props.data));
const myEntityConfig = computed(() => type.value ? getEntityConfig(type.value) : null);

// Check if a row has displayable data
const hasData = (filterKey) => {
  if (filterKey === null) return true; // Dividers are handled separately
  if (filterKey === 'doi' && type.value === 'works') return !!doi.value;
  if (filterKey === 'ids.arxiv' && type.value === 'works') return !!arxivId.value;
  if (filterKey === 'reviews') return type.value === 'works' && (hasReviews(props.data) || !!withdrawnNote.value);
  // An editor sees the Funders row even when the work has none, so the pencil can add one (oxjob #3033).
  if (filterKey === 'funders.id' && fundingMode.value) return true;
  const facetConfig = getFacetConfig(type.value, filterKey);
  if (!facetConfig?.extractFn) return false;
  try {
    const value = facetConfig.extractFn(props.data);
    if (Array.isArray(value)) return value.length > 0;
    return value !== null && value !== undefined;
  } catch {
    return false;
  }
};

const rowsToShow = computed(() => {
  if (!myEntityConfig.value || !props.data) return [];
  let rows = [...(myEntityConfig.value.rowsToShowOnEntityPage || [])];

  // Hide "In DOAJ" for repositories — it's not relevant
  if (type.value === 'sources' && props.data.type === 'repository') {
    rows = rows.filter(row => row !== 'is_in_doaj');
  }
  // A work's trials row waits for Launch B (oxjob #3263): its facet doesn't exist before.
  if (type.value === 'works' && !worksTrialFieldsVisible()) {
    rows = rows.filter(row => row !== 'clinical_trials.id');
  }

  // Filter out rows that don't have data (but keep nulls for now)
  const filteredRows = rows.filter(row => row === null || hasData(row));

  // Remove leading nulls
  while (filteredRows[0] === null) {
    filteredRows.shift();
  }

  // Remove trailing nulls
  while (filteredRows[filteredRows.length - 1] === null) {
    filteredRows.pop();
  }

  // Collapse consecutive nulls into single null
  const result = [];
  for (const row of filteredRows) {
    if (row === null && result[result.length - 1] === null) {
      continue; // Skip consecutive nulls
    }
    result.push(row);
  }

  return result;
});

// Index of the first null divider in the final rendered row list (or -1 if
// none). The `after-first-divider` slot fires here exactly once.
const firstDividerIndex = computed(() => rowsToShow.value.indexOf(null));

const doi = computed(() => bareDoi(props.data?.doi));
const doiUrl = computed(() => (doi.value ? `https://doi.org/${doi.value}` : null));
const arxivId = computed(() => bareArxivId(props.data?.ids?.arxiv));

// Null when the id doesn't parse, which hides the row.
const openAlexIdShort = computed(() => openalexId.toDisplayFormat(props.data?.id, 'short'));
</script>