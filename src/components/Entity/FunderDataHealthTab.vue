<template>
  <div class="pa-6 funder-data-health-tab">
    <div class="beta-banner text-body-2 mb-5">
      <v-icon size="14" class="mr-1">mdi-flask-outline</v-icon>
      This tab is in beta. It shows how complete and well linked this funder's grant data is on OpenAlex.
      Feedback welcome at <a href="mailto:support@openalex.org">support@openalex.org</a>.
    </div>
    <data-health-panel :funder-id="entityData.id" :curator="isCurator" />
  </div>
</template>

<script setup>
// The public funder page's Data health tab (oxjob #3033), modelled on the source page's Harvest tab
// (SourceHarvestTab.vue). Gated on features.grant_curation during the beta (EntityPage.vue). A curator of this funder
// also gets the "fix this" links.
import { computed } from 'vue';
import { useStore } from 'vuex';
import DataHealthPanel from '@/components/FunderView/DataHealthPanel.vue';
import { shortFunderId } from '@/grantCuration/ids';

defineOptions({ name: 'FunderDataHealthTab' });
const props = defineProps({ entityData: { type: Object, required: true } });
const store = useStore();
const isCurator = computed(() => store.getters['user/isFunderCurator']
  && (store.getters['user/organizationFunderIds'] || []).map(shortFunderId).includes(shortFunderId(props.entityData.id)));
</script>

<style scoped>
.beta-banner { background: rgba(0, 0, 0, 0.04); border-radius: 6px; padding: 8px 12px; color: rgba(0, 0, 0, 0.6); }
</style>
