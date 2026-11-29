<template>
  <!-- A search that runs past the API's time budget answers with what it found by then, marked
       meta.timed_out (oxjob #2500): its count falls short of the full set and can differ from run
       to run, so say so beside the count. One note for every results view. -->
  <div v-if="meta?.timed_out" class="search-timed-out text-body-2" role="status">
    <v-icon size="16" class="mr-1" color="warning">mdi-timer-alert-outline</v-icon>
    This search ran out of time and stopped early, so the count is incomplete and can change between runs.
    Narrow the query or split it into smaller ones.
    <a :href="HELP_URL" target="_blank" rel="noopener">Learn more</a>
  </div>
</template>

<script setup>
defineProps({
  meta: { type: Object, default: null },
});
const HELP_URL = 'https://help.openalex.org/api/searching/#when-a-search-runs-out-of-time';
</script>

<style scoped>
.search-timed-out {
  color: rgba(0, 0, 0, 0.75);
}
</style>
