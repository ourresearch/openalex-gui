<template>
  <!-- A calculation's answer on today's results page: the chart, its table and the works behind it (oxjob #1660). -->
  <nl-results v-model:view="view" :results-object="resultsObject" />
</template>

<script setup>
import { ref, watch, onMounted } from 'vue';
import { useStore } from 'vuex';

import NlResults from '@/components/NlSearch/NlResults.vue';
import { defaultFormat, loadPickChart, normalizeView, answerView } from '@/components/NlSearch/nlChart';

defineOptions({ name: 'OneBoxAnswer' });

const props = defineProps({ resultsObject: Object });

const store = useStore();
const view = ref(normalizeView(null));
// Each new query opens on the format that suits it; a pick by hand holds until the next one.
watch(() => store.getters.shownOql, (oql) => {
  if (oql && props.resultsObject) view.value = answerView(view.value, defaultFormat(props.resultsObject, oql));
}, { immediate: true });
onMounted(loadPickChart);
</script>
