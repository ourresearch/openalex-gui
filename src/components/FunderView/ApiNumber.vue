<template>
  <span class="api-number">
    <router-link v-if="to" :to="to" class="api-number-value">{{ text }}</router-link>
    <span v-else class="api-number-value">{{ text }}</span>
    <a v-if="api" :href="api" target="_blank" rel="noopener" class="api-number-api" title="The API query behind this number"
       :aria-label="`API query for ${text}`" @click.exact.prevent="$store.commit('openApiDialog', api)">
      <v-icon size="12">mdi-api</v-icon>
    </a>
  </span>
</template>

<script setup>
// A number that opens the records it counts, with the API query that reproduces it (oxjob #3033).
import { computed } from 'vue';
import { fmt } from '@/grantCuration/publicApi';

defineOptions({ name: 'ApiNumber' });
const props = defineProps({
  value: { type: [Number, String], default: null },
  to: { type: [Object, String], default: null },
  api: { type: String, default: '' },
  suffix: { type: String, default: '' },
});
const text = computed(() => (typeof props.value === 'number' ? fmt(props.value) : (props.value ?? '—')) + (props.value === null ? '' : props.suffix));
</script>

<style scoped>
.api-number { white-space: nowrap; }
.api-number-value { color: inherit; text-decoration: none; }
a.api-number-value { color: #1a56db; }
a.api-number-value:hover { text-decoration: underline; }
.api-number-api { margin-left: 3px; opacity: .45; text-decoration: none; vertical-align: 1px; }
.api-number-api:hover { opacity: 1; }
</style>
