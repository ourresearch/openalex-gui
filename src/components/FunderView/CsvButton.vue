<template>
  <v-btn size="x-small" variant="text" prepend-icon="mdi-download" class="text-none" :disabled="!rows.length" @click="download">
    CSV
  </v-btn>
</template>

<script setup>
// Every funder-view list exports to CSV (oxjob #3033).
import { exportArrayToCsv } from '@/utils/csvExport';

defineOptions({ name: 'CsvButton' });
const props = defineProps({
  rows: { type: Array, default: () => [] },
  columns: { type: Array, required: true }, // [{key, label, transform?}]
  filename: { type: String, default: 'openalex.csv' },
});
function download() {
  exportArrayToCsv(props.rows, props.columns, props.filename);
}
</script>
