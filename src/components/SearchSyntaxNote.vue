<template>
  <!-- A search with a quotation mark or parenthesis missing still runs, read another way: say so under the
       search box (oxjob #3396). A search that can't run at all gets SearchErrorAlert instead. -->
  <div v-if="notes.length" class="search-syntax-note text-body-2 d-flex align-start px-4 py-3" role="status">
    <v-icon size="18" class="mr-2 mt-1" color="warning">mdi-alert-outline</v-icon>
    <div>
      <div v-for="note in notes" :key="note">{{ note }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { url } from '@/url';
import { strayMarkNotes } from '@/utils/strayMarks';

defineOptions({ name: 'SearchSyntaxNote' });

const route = useRoute();

const notes = computed(() => {
  const search = url.getSearchFromRoute(route);
  // Semantic search reads the whole text as prose: no mark is syntax there.
  return !search || search.type === 'search.semantic' ? [] : strayMarkNotes(search.value);
});
</script>

<style scoped>
.search-syntax-note {
  border: 1px solid rgb(var(--v-theme-warning));
  border-radius: 4px;
  background: rgba(var(--v-theme-warning), 0.06);
}
</style>
