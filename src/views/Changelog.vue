<template>
  <div class="changelog">
    <aside class="side">
      <h1 class="page-title">Changelog</h1>
      <p class="intro">What changed in OpenAlex, and what to do about it.</p>
      <p class="rule">We leave out tiny changes, brief mistakes that need nothing from you, and removals for legal, privacy or security reasons.</p>

      <label class="search">
        <v-icon size="18">mdi-magnify</v-icon>
        <input v-model="search" type="search" placeholder="Search updates" aria-label="Search updates">
      </label>

      <div class="filters">
        <div class="filters-head">
          <span>Filter</span>
          <router-link v-if="isFiltered" class="novice-link" to="/changelog">Clear</router-link>
        </div>
        <details v-for="facet in FACETS" :key="facet.key" :open="!!picked[facet.key]">
          <summary>
            <span>{{ facet.label }}<b v-if="picked[facet.key]">{{ picked[facet.key] }}</b></span>
            <v-icon size="18">mdi-chevron-down</v-icon>
          </summary>
          <router-link
            v-for="value in facet.values"
            :key="value"
            class="option novice-link"
            :class="{ picked: picked[facet.key] === value }"
            :to="{ path: '/changelog', query: toQuery({ ...picked, [facet.key]: picked[facet.key] === value ? '' : value }) }"
            replace
          >{{ value }}<span class="count">{{ countWith(facet.key, value) }}</span></router-link>
        </details>
      </div>

      <div class="follow">
        <a class="novice-link" :href="RSS_URL"><v-icon size="16">mdi-rss</v-icon>Get updates by RSS</a>
        <changelog-copy-link :url="RSS_URL" />
      </div>
    </aside>

    <section class="feed" aria-label="Updates">
      <template v-if="cards">
        <changelog-timeline :entries="matches.slice(0, shown)">
          <button v-if="matches.length > shown" type="button" class="more" @click="shown += PAGE_SIZE">View more</button>
        </changelog-timeline>
        <p v-if="!matches.length" class="empty">
          No updates match. <router-link to="/changelog">See all updates</router-link>
        </p>
      </template>
      <p v-else-if="!loading" class="empty">The changelog didn't load. Please try again in a few minutes.</p>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ChangelogCopyLink from '@/components/Changelog/ChangelogCopyLink.vue';
import ChangelogTimeline from '@/components/Changelog/ChangelogTimeline.vue';
import { FACETS, PAGE_SIZE, RSS_URL, filterEntries, readQuery, searchText, toQuery } from '@/changelog.mjs';
import { useChangelog } from '@/composables/useChangelog.js';

defineOptions({ name: 'ChangelogPage' });

const route = useRoute();
const router = useRouter();
const { page, loading } = useChangelog();

const cards = computed(() => page.value?.cards);
const picked = computed(() => readQuery(route.query));
const isFiltered = computed(() => Object.keys(picked.value).length > 0);
// The whole text of every entry, read the first time someone searches (cards carry title and summary only).
const texts = ref(null);
watch(() => picked.value.q, async (q) => {
  if (!q || texts.value || import.meta.server) return;
  const res = await fetch('/changelog.json');
  if (res.ok) texts.value = Object.fromEntries((await res.json()).entries.map((e) => [e.slug, searchText(e)]));
}, { immediate: true });
const matches = computed(() => filterEntries(cards.value || [], picked.value, texts.value));
const countWith = (key, value) => filterEntries(cards.value || [], { ...picked.value, [key]: value }, texts.value).length;

const search = computed({
  get: () => picked.value.q || '',
  set: (q) => router.replace({ path: '/changelog', query: toQuery({ ...picked.value, q }) }),
});

const shown = ref(PAGE_SIZE);
watch(picked, () => { shown.value = PAGE_SIZE; });
</script>

<style scoped lang="scss">
.changelog {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 72px;
  max-width: 1160px;
  margin: 0 auto;
  padding: 72px 24px 96px;

  // The global link colour (App.vue) is for links in text: titles, tags and filters
  // here carry its opt-out class, novice-link.
}

.side {
  align-self: start;
  position: sticky;
  top: 32px;
}

.page-title {
  margin: 0 0 8px;
  font-size: 44px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
  color: var(--ox-text-primary);
}

.intro {
  margin: 0 0 8px;
  font-size: 16px;
  line-height: 24px;
  color: var(--ox-text-tertiary);
}

.rule {
  margin: 0 0 24px;
  font-size: 13px;
  line-height: 20px;
  color: var(--ox-text-muted);
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--ox-border-default);
  border-radius: 8px;
  color: var(--ox-text-muted);

  &:focus-within { border-color: var(--ox-text-primary); }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: none;
    font-size: 14px;
    color: var(--ox-text-primary);
  }
}

.filters {
  margin-top: 24px;
  font-size: 14px;

  .filters-head {
    display: flex;
    justify-content: space-between;
    padding-bottom: 12px;
    font-weight: 500;
    color: var(--ox-text-primary);

    a { font-weight: 400; color: var(--ox-text-tertiary); }
  }

  details {
    border-top: 1px solid var(--ox-border-default);

    &:last-child { border-bottom: 1px solid var(--ox-border-default); }
    &[open] { padding-bottom: 10px; }
    &[open] summary .v-icon { transform: rotate(180deg); }
  }

  summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 9px 0;
    cursor: pointer;
    list-style: none;
    color: var(--ox-text-tertiary);

    &::-webkit-details-marker { display: none; }
    &:hover { color: var(--ox-text-primary); }
    b { margin-left: 8px; font-weight: 500; color: var(--ox-text-primary); }
  }
}

.option {
  display: flex;
  justify-content: space-between;
  padding: 5px 8px;
  border-radius: 6px;
  color: var(--ox-text-secondary);
  text-decoration: none;

  &:hover { background: var(--ox-bg-muted); }
  &.picked { background: var(--ox-bg-emphasis); color: var(--ox-text-primary); font-weight: 500; }
  .count { color: var(--ox-text-muted); font-weight: 400; }
}

.follow {
  display: flex;
  white-space: nowrap;
  justify-content: space-between;
  align-items: center;
  margin-top: 18px;
  font-size: 13px;

  a {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ox-text-tertiary);
    text-decoration: none;

    &:hover { color: var(--ox-text-primary); }
  }
}

.empty {
  font-size: 15px;
  color: var(--ox-text-tertiary);
}

.more {
  padding: 8px 16px;
  border: 1px solid var(--ox-border-default);
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--ox-text-primary);

  &:hover { border-color: var(--ox-text-primary); }
}

@media (max-width: 960px) {
  .changelog {
    grid-template-columns: minmax(0, 1fr);
    gap: 40px;
    padding: 40px 20px 72px;
  }

  .side { position: static; }
}

@media (max-width: 700px) {
  .page-title { font-size: 36px; }
}
</style>
