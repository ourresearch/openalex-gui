<template>
  <div v-if="links.proposals.length || links.funderPage" class="d-flex align-center flex-wrap">
    <!-- Award page header buttons (oxjob #2933): the funded proposal's public text,
         where the award lists one in `proposals`, and the funder's own page. -->
    <v-btn
      v-for="(p, i) in links.proposals"
      :key="p.url"
      rounded
      variant="flat"
      color="primary"
      :href="p.url"
      target="_blank"
      rel="noopener"
      class="mr-3 mb-1"
    >
      <v-icon start>mdi-file-document-outline</v-icon>
      {{ links.proposals.length > 1 ? `Read proposal ${i + 1}` : 'Read the proposal' }}
      <v-icon size="x-small" class="ml-1">mdi-open-in-new</v-icon>
    </v-btn>
    <v-btn
      v-if="links.funderPage"
      rounded
      variant="flat"
      color="grey-darken-1"
      :href="links.funderPage"
      target="_blank"
      rel="noopener"
      class="mr-3 mb-1"
    >
      Funder's page
      <v-icon size="x-small" class="ml-1">mdi-open-in-new</v-icon>
    </v-btn>
    <span v-if="links.viaOgrants" class="text-caption text-medium-emphasis mb-1">
      Proposal shared on
      <a href="https://www.ogrants.org" target="_blank" rel="noopener">Open Grants</a>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { awardLinkouts } from '@/awardLinkouts';

defineOptions({ name: 'AwardLinkouts' });

const props = defineProps({
  data: Object,
});

const links = computed(() => awardLinkouts(props.data));
</script>
