<template>
  <!-- The one search box (oxjob #1660), behind `one_box`: today's results page whole (Basic, builder, OQL), with the
       chat beside it. The chat opens by itself only for a question typed in the box; the ordinary results are already
       on the page by then, and stay until the answer replaces them. -->
  <div class="one-box" :class="{ 'one-box--stacked': !mdAndUp, 'one-box--chat': chatOpen }">
    <oql-serp class="one-box-page" :results-object="resultsObject" :search-error="searchError">
      <template #above>
        <!-- Signed out, a question still gets its ordinary results, and this line. -->
        <v-alert
          v-if="signInFor"
          type="info"
          variant="tonal"
          density="compact"
          icon="mdi-creation-outline"
          class="mb-4"
          closable
          @click:close="signInFor = null"
        >
          That reads like a question.
          <router-link :to="{ name: 'Login', query: { redirect: askPath } }">Sign in for free</router-link>
          and we'll answer it. Below are the works that match your words.
        </v-alert>
      </template>
    </oql-serp>

    <aside v-if="chatOpen" class="one-box-chat">
      <nl-chat ref="chatRef" :focus-on-open="openedByHand" @collapse="setChat(false)" />
    </aside>
    <button v-else type="button" class="one-box-tab" aria-label="Ask a question" @click="openByHand">
      <v-icon size="18" color="primary">mdi-creation-outline</v-icon>
      <span class="one-box-tab-label">Ask</span>
    </button>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { useDisplay } from 'vuetify';

import OqlSerp from '@/components/OqlSerp.vue';
import NlChat from '@/components/NlSearch/NlChat.vue';
import { takeQuestion } from '@/components/NlSearch/oneBox';

defineOptions({ name: 'OneBoxSerp' });

defineProps({
  resultsObject: Object,
  searchError: String,
});

const store = useStore();
const route = useRoute();
const router = useRouter();
const { mdAndUp } = useDisplay();

// Closed until someone asks; then it stays as they left it for the visit.
const CHAT_KEY = 'oneBox.chatOpen';
function wasOpen() {
  try { return sessionStorage.getItem(CHAT_KEY) === '1'; } catch (e) { return false; }
}
// `?ask=` (a link, or back from signing in): the chat takes the question as it opens.
const chatOpen = ref(!!route.query.ask || wasOpen());
const openedByHand = ref(false);
const chatRef = ref(null);
function setChat(open) {
  chatOpen.value = open;
  try { sessionStorage.setItem(CHAT_KEY, open ? '1' : '0'); } catch (e) { /* private mode */ }
}
function openByHand() {
  openedByHand.value = true;
  setChat(true);
}

const signInFor = ref(null);
const askPath = computed(() => router.resolve({
  name: 'Serp', params: { entityType: 'works' }, query: { ask: signInFor.value },
}).fullPath);

watch(() => store.state.boxQuestion, async (q) => {
  signInFor.value = null;  // the next search clears the last question
  const text = takeQuestion(q);
  if (!text) return;
  if (!store.getters['user/userId']) {
    signInFor.value = text;
    return;
  }
  openedByHand.value = false;
  setChat(true);
  await nextTick();
  chatRef.value?.askNew(text);
}, { immediate: true });
</script>

<style scoped>
.one-box {
  display: flex;
  align-items: flex-start;
}
.one-box-page {
  flex: 1 1 auto;
  min-width: 0;
}
.one-box-chat,
.one-box-tab {
  position: sticky;
  top: var(--chrome-height, 56px);
  height: calc(100dvh - var(--chrome-height, 56px));
  background: #fff;
  border-left: 1px solid rgba(0, 0, 0, 0.08);
}
.one-box-chat {
  flex: 0 0 380px;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.one-box-tab {
  flex: 0 0 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding-top: 14px;
  color: rgba(0, 0, 0, 0.6);
  cursor: pointer;
}
.one-box-tab:hover {
  background: rgba(0, 0, 0, 0.03);
}
.one-box-tab-label {
  writing-mode: vertical-rl;
  font-size: 13px;
}
/* The chat's head row; the one-mode page styles it from its own columns (NlSerp.vue). */
.one-box-chat :deep(.nl-col-head) {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  min-height: 48px;
  padding: 0 8px 0 16px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}
.one-box-chat :deep(.nl-col-title) {
  font-size: 14px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.8);
}
/* Three columns leave the results a strip on a laptop: while the chat is open there, the facets step aside. */
@media (max-width: 1599px) {
  .one-box--chat :deep(.group-by-sidebar) {
    display: none;
  }
}
/* A phone: the chat comes first, only as tall as what was said, and the page follows it. */
.one-box--stacked {
  flex-direction: column-reverse;
  align-items: stretch;
}
.one-box--stacked .one-box-chat {
  position: static;
  flex: 0 0 auto;
  height: auto;
  max-height: min(60dvh, 480px);
  border-left: none;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}
.one-box--stacked .one-box-tab {
  position: static;
  flex-direction: row;
  height: 40px;
  padding: 0 16px;
  border-left: none;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}
.one-box--stacked .one-box-tab-label {
  writing-mode: horizontal-tb;
}
</style>
