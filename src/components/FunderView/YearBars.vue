<template>
  <div class="year-bars">
    <div v-if="title" class="yb-head">
      <span class="fv-h">{{ title }}</span>
      <a v-if="api" :href="api" target="_blank" rel="noopener" class="yb-api" title="The API query behind these numbers"
         @click.exact.prevent="$store.commit('openApiDialog', api)"><v-icon size="13">mdi-api</v-icon></a>
      <v-spacer />
      <csv-button v-if="buckets.length" :rows="buckets" :columns="[{ key: 'label', label: 'period' }, { key: 'count', label: countLabel }, { key: 'pct', label: 'percent' }]" :filename="csvName" />
    </div>
    <div v-if="loading"><v-skeleton-loader type="image" height="110" /></div>
    <div v-else-if="!buckets.length" class="text-body-2 text-medium-emphasis">{{ empty }}</div>
    <div v-else class="yb-chart" @pointerleave="hover = null">
      <div v-if="hover !== null" class="yb-tip">
        <b>{{ buckets[hover].display || buckets[hover].count.toLocaleString() }}</b> {{ unit }} · {{ buckets[hover].label }}
      </div>
      <div v-for="(b, i) in buckets" :key="b.label" class="yb-col" tabindex="0" :aria-label="`${b.label}: ${b.display || b.count}`"
           @pointerenter="hover = i" @focus="hover = i" @blur="hover = null">
        <router-link v-if="b.to" :to="b.to" class="yb-slot"><div class="yb-bar" :style="{ height: h(b) }" /></router-link>
        <div v-else class="yb-slot"><div class="yb-bar" :style="{ height: h(b) }" /></div>
        <div class="yb-x">{{ showLabel(i) ? b.short || b.label : '' }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Bars over time (years or months) for the funder view and Data health (oxjob #3033), in the Harvest tab's style.
// A bucket: {label, count, value?, display?, to?, short?}; `value` (0-100) draws a percentage instead of a count.
import { ref, computed } from 'vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';

defineOptions({ name: 'YearBars' });
const props = defineProps({
  title: { type: String, default: '' },
  buckets: { type: Array, default: () => [] },
  api: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  unit: { type: String, default: 'records' },
  countLabel: { type: String, default: 'count' },
  empty: { type: String, default: 'No data yet.' },
  csvName: { type: String, default: 'openalex.csv' },
  percent: { type: Boolean, default: false },
});
const hover = ref(null);
// Percentages scale to the largest share (at least 10%), so low but real shares stay visible; the tip says the value.
const top = computed(() => (props.percent
  ? Math.max(10, ...props.buckets.map((b) => b.value || 0))
  : Math.max(1, ...props.buckets.map((b) => b.count || 0))));
const h = (b) => {
  const v = props.percent ? (b.value || 0) : (b.count || 0);
  return v ? `${Math.max(2, Math.round((v / top.value) * 100))}px` : '0px';
};
const step = computed(() => Math.max(1, Math.ceil(props.buckets.length / 12)));
const showLabel = (i) => i % step.value === 0;
</script>

<style scoped>
.fv-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #5c5c5c; line-height: 1.4; }
.yb-head { display: flex; align-items: center; gap: 4px; }
.yb-api { opacity: .45; text-decoration: none; }
.yb-api:hover { opacity: 1; }
.yb-chart { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 140px; padding-top: 24px; border-bottom: 1px solid #ddd; }
.yb-col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: stretch; height: 100%; justify-content: flex-end; outline: none; }
.yb-slot { display: flex; align-items: flex-end; height: 100px; text-decoration: none; }
.yb-bar { width: 100%; background: #6b8fd6; border-radius: 2px 2px 0 0; }
.yb-col:hover .yb-bar, .yb-col:focus .yb-bar { background: #3f68c2; }
.yb-x { font-size: 10px; color: #777; text-align: center; height: 16px; white-space: nowrap; overflow: visible; }
.yb-tip { position: absolute; top: 0; left: 0; font-size: 12px; background: #fff; border: 1px solid #e5e5e5; border-radius: 4px; padding: 1px 6px; }
</style>
