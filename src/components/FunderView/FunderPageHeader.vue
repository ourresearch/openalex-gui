<template>
  <div class="funder-page-header mb-5">
    <div class="d-flex flex-wrap align-center ga-3">
      <div class="flex-grow-1 min-w-0">
        <div class="text-caption text-medium-emphasis text-uppercase fph-kicker">{{ kicker }}</div>
        <h1 class="text-h5 font-weight-bold fph-title">{{ title }}</h1>
      </div>
      <v-select
        v-if="ctx.funders.value.length > 1"
        :model-value="ctx.funderId.value"
        :items="pickerItems"
        item-title="title"
        item-value="value"
        variant="outlined"
        density="compact"
        hide-details
        class="fph-picker"
        label="Funder record"
        @update:model-value="ctx.setFunder"
      />
    </div>
    <div v-if="ctx.funder.value" class="text-body-2 text-medium-emphasis mt-1">
      <router-link :to="`/funders/${ctx.funderId.value}`">{{ ctx.funder.value.display_name }}</router-link>
      · {{ ctx.funderId.value }}
      <span class="beta-chip ml-2">Beta</span>
    </div>
    <p v-if="$slots.default" class="text-body-2 text-grey-darken-1 mt-3 mb-0"><slot /></p>
    <v-alert v-if="!ctx.funderId.value" type="info" variant="tonal" class="mt-4">
      Your organization isn't linked to a funder record yet. Email
      <a href="mailto:support@openalex.org">support@openalex.org</a> to set it up.
    </v-alert>
  </div>
</template>

<script setup>
// Title, funder record and record picker for every funder-portal page (oxjob #3033).
import { computed } from 'vue';

defineOptions({ name: 'FunderPageHeader' });
const props = defineProps({
  ctx: { type: Object, required: true },
  title: { type: String, required: true },
  kicker: { type: String, default: 'Funder' },
});
const pickerItems = computed(() => props.ctx.funders.value.map((f) => ({
  title: `${f.display_name} (${String(f.id).split('/').pop()})`, value: String(f.id).split('/').pop(),
})));
</script>

<style scoped>
.fph-kicker { letter-spacing: .06em; }
.fph-title { line-height: 1.25; }
.fph-picker { max-width: 340px; min-width: 220px; }
.min-w-0 { min-width: 0; }
.beta-chip { font-size: 11px; font-weight: 600; color: #7a5c00; background: #fff4d6; border-radius: 4px; padding: 1px 6px; }
</style>
