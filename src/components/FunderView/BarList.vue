<template>
  <div class="bar-list">
    <div v-if="title" class="bar-list-head">
      <span class="fv-h">{{ title }}</span>
      <a v-if="api" :href="api" target="_blank" rel="noopener" class="bar-list-api" title="The API query behind these numbers"
         @click.exact.prevent="$store.commit('openApiDialog', api)"><v-icon size="13">mdi-api</v-icon></a>
      <v-spacer />
      <csv-button v-if="items.length" :rows="items" :columns="csvColumns" :filename="csvName" />
    </div>
    <div v-if="loading" class="py-2"><v-skeleton-loader type="text@4" /></div>
    <div v-else-if="!items.length" class="text-body-2 text-medium-emphasis py-2">{{ empty }}</div>
    <template v-else>
      <div v-for="it in shown" :key="it.key || it.name" class="bar-row">
        <div class="bar-name" :title="it.name">
          <router-link v-if="it.to" :to="it.to">{{ it.name }}</router-link>
          <span v-else>{{ it.name }}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" :style="{ width: barWidth(it.count) }" /></div>
        <div class="bar-count">
          <api-number :value="it.count" :to="it.countTo" :api="it.api" />
          <span v-if="it.extra" class="bar-extra">{{ it.extra }}</span>
        </div>
      </div>
      <button v-if="items.length > max" type="button" class="bar-more" @click="all = !all">
        {{ all ? 'Show fewer' : `Show all ${items.length}` }}
      </button>
    </template>
  </div>
</template>

<script setup>
// A ranked list with bars (oxjob #3033): group-by results on the funder view. Each row's count can link to the records
// it counts; the API icon in the head opens the query behind the list. CSV export of every row.
import { ref, computed } from 'vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';

defineOptions({ name: 'BarList' });
const props = defineProps({
  title: { type: String, default: '' },
  items: { type: Array, default: () => [] }, // {name, count, to?, countTo?, api?, extra?, key?}
  api: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  max: { type: Number, default: 10 },
  empty: { type: String, default: 'Nothing to show.' },
  csvName: { type: String, default: 'openalex.csv' },
});
const all = ref(false);
const shown = computed(() => (all.value ? props.items : props.items.slice(0, props.max)));
const top = computed(() => Math.max(1, ...props.items.map((i) => i.count || 0)));
const barWidth = (n) => `${Math.max(1, Math.round(((n || 0) / top.value) * 100))}%`;
const csvColumns = [{ key: 'name', label: 'name' }, { key: 'count', label: 'count' }, { key: 'extra', label: 'note' }, { key: 'key', label: 'id' }];
</script>

<style scoped>
.fv-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #5c5c5c; line-height: 1.4; }
.bar-list-head { display: flex; align-items: center; gap: 4px; margin-bottom: 4px; }
.bar-list-api { opacity: .45; text-decoration: none; }
.bar-list-api:hover { opacity: 1; }
.bar-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(40px, 1.4fr) auto; gap: 10px; align-items: center; padding: 3px 0; font-size: 13px; }
.bar-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar-name a { color: inherit; text-decoration: none; }
.bar-name a:hover { text-decoration: underline; }
.bar-track { height: 8px; background: #f1f1ef; border-radius: 4px; overflow: hidden; }
.bar-fill { height: 100%; background: #6b8fd6; border-radius: 4px; }
.bar-count { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.bar-extra { color: #6b6b6b; margin-left: 6px; font-size: 12px; }
.bar-more { background: none; border: 0; padding: 4px 0; color: #1a56db; font-size: 13px; cursor: pointer; }
</style>
