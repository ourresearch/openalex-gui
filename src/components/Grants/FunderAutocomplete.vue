<template>
  <v-autocomplete
    :model-value="modelValue"
    v-model:search="query"
    :items="options"
    item-title="display_name"
    item-value="id"
    return-object
    :loading="loading"
    no-filter
    hide-details
    clearable
    variant="outlined"
    density="compact"
    :label="label"
    :placeholder="placeholder"
    :no-data-text="query?.length >= 2 ? 'No funder found' : 'Type a funder name'"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps" :subtitle="item.raw.hint" />
    </template>
  </v-autocomplete>
</template>

<script setup>
// Pick a funder from OpenAlex's funder autocomplete (oxjob #3033). v-model is {id, display_name} or null.
import { ref, watch } from 'vue';
import { api } from '@/api';

defineOptions({ name: 'FunderAutocomplete' });
defineProps({
  modelValue: { type: Object, default: null },
  label: { type: String, default: '' },
  placeholder: { type: String, default: 'Search funders' },
});
defineEmits(['update:modelValue']);

const query = ref('');
const options = ref([]);
const loading = ref(false);
let timer = null;

watch(query, (q) => {
  clearTimeout(timer);
  if (!q || q.length < 2) { options.value = []; return; }
  timer = setTimeout(async () => {
    loading.value = true;
    try {
      const rows = await api.getAutocomplete('funders', { q });
      if (query.value === q) options.value = (rows || []).filter((r) => /F\d+/i.test(r.id || ''));
    } catch {
      options.value = [];
    } finally {
      loading.value = false;
    }
  }, 200);
});
</script>
