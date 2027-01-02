<template>
  <!-- Which works this page counts, when it isn't what a plain search counts (oxjob #1437): a preview of the
       9 Feb 2027 merge, or an old link that names a corpus. -->
  <div v-if="isPreview || corpusNote" class="works-notice" role="status">
    <div v-if="isPreview">
      Preview: counts as they will be from 9 February 2027
      <!-- a plain link: leaving needs a fresh page, since in-app links keep the preview -->
      <a :href="leavePreviewHref">Leave preview</a>
    </div>
    <div v-if="corpusNote">
      {{ corpusNote }}
      <a href="#" @click.prevent="showAllWorks">{{ corpus === 'all' ? 'Use the plain link' : 'Show all works' }}</a>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { url } from '@/url';
import { isPreviewQuery, worksMerged } from '@/worksCorpus';

defineOptions({ name: 'WorksNotice' });

const NOTES = {
  core: 'This link shows the core corpus only. It leaves out the expansion works, added from DataCite and repositories.',
  expansion: 'This link shows the expansion corpus only: works added from DataCite and repositories.',
  all: 'This link shows all works, which is now the normal view.',
};

const route = useRoute();
const router = useRouter();
const store = useStore();

const isPreview = computed(() => isPreviewQuery(route.query));
const leavePreviewHref = computed(() => {
  const query = { ...route.query };
  delete query.preview;
  return router.resolve({ ...route, query }).href;
});

const isWorksSearch = computed(() =>
  route.name === 'OqlQuery' || (route.name === 'Serp' && route.params.entityType === 'works'));
const corpus = computed(() =>
  (worksMerged() && isWorksSearch.value ? url.namedCorpus(route.query, store.state.query.queryOqo) : null));
const corpusNote = computed(() => NOTES[corpus.value]);

function showAllWorks() {
  if (route.query.oql) return store.dispatch('query/clearCorpus');
  return url.pushToRoute(router, { name: route.name, params: route.params, query: url.withoutCorpus(route.query) });
}
</script>

<style scoped>
.works-notice {
  padding: 8px 16px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  background: rgba(0, 0, 0, 0.025);
  font-size: 13px;
  line-height: 1.5;
}
.works-notice a {
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
}
</style>
