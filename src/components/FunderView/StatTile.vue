<template>
  <div class="stat-tile">
    <div class="stat-label">{{ label }}</div>
    <div class="stat-value">
      <v-skeleton-loader v-if="loading" type="text" width="80" />
      <api-number v-else :value="value" :to="to" :api="api" :suffix="suffix" />
    </div>
    <div v-if="sub" class="stat-sub">{{ sub }}</div>
  </div>
</template>

<script setup>
// One headline number on a funder-view tab (oxjob #3033).
import ApiNumber from '@/components/FunderView/ApiNumber.vue';

defineOptions({ name: 'StatTile' });
defineProps({
  label: { type: String, required: true },
  value: { type: [Number, String], default: null },
  to: { type: [Object, String], default: null },
  api: { type: String, default: '' },
  sub: { type: String, default: '' },
  suffix: { type: String, default: '' },
  loading: { type: Boolean, default: false },
});
</script>

<style scoped>
.stat-tile { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
.stat-label { font-size: 12px; color: #6b6b6b; line-height: 1.3; }
.stat-value { font-size: 22px; font-weight: 600; line-height: 1.3; margin-top: 2px; }
.stat-sub { font-size: 12px; color: #6b6b6b; margin-top: 2px; }
</style>
