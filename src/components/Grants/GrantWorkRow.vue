<template>
  <div class="grant-work-row" :class="{ removed }">
    <div class="content">
      <router-link :to="`/works/${shortId}`" class="gwr-title text-body-1 font-weight-medium">{{ work.display_name || shortId }}</router-link>
      <div class="meta text-body-2 text-medium-emphasis">
        <span v-if="work.publication_year">{{ work.publication_year }}</span>
        <span v-if="authors"> · {{ authors }}</span>
        <span v-if="source"> · <i>{{ source }}</i></span>
      </div>
      <div class="chips">
        <v-chip v-if="work.type" size="x-small" variant="outlined">{{ workType(work.type) }}</v-chip>
        <v-chip v-for="c in chips" :key="c" size="x-small" variant="outlined" color="success">{{ c }}</v-chip>
        <v-chip v-if="removed" size="x-small" variant="outlined" color="error">Removed · applied in 1-2 days</v-chip>
      </div>
      <div v-for="f in (removed ? [] : flags)" :key="f" class="flag text-body-2">
        <v-icon size="14" color="warning">mdi-alert-outline</v-icon> {{ f }}
      </div>
    </div>
    <div class="aside"><slot /></div>
  </div>
</template>

<script setup>
// One work in the grant reporting lists (oxjob #2653): the SERP row's title / year · authors · source, plus status
// chips, the rule-based flags and an action slot.
import { computed } from 'vue';
import { workAuthors, workSource, workType } from '@/views/Settings/grantFormat';

defineOptions({ name: 'GrantWorkRow' });
const props = defineProps({
  work: { type: Object, required: true },
  flags: { type: Array, default: () => [] },
  chips: { type: Array, default: () => [] },
  removed: { type: Boolean, default: false },
});
const shortId = computed(() => (String(props.work.id || '').match(/W\d+/i) || [''])[0].toUpperCase());
const authors = computed(() => workAuthors(props.work));
const source = computed(() => workSource(props.work));
</script>

<style scoped>
.grant-work-row { display: flex; gap: 12px; padding: 14px 16px; border-top: 1px solid rgba(0, 0, 0, .06); align-items: flex-start; }
.grant-work-row:first-child { border-top: none; }
.content { flex: 1; min-width: 0; }
.gwr-title { color: #2563eb; text-decoration: none; line-height: 1.35; }
.gwr-title:hover { text-decoration: underline; }
.removed .gwr-title { text-decoration: line-through; color: #8a8a8a; }
.meta { margin-top: 2px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.flag { color: #9a6700; margin-top: 6px; }
.aside { flex: none; display: flex; align-items: center; gap: 6px; }
@media (max-width: 700px) {
  .grant-work-row { flex-direction: column; gap: 8px; }
}
</style>
