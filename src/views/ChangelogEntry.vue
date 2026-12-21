<template>
  <div class="changelog-entry">
    <template v-if="entry">
      <nav class="crumbs" aria-label="Breadcrumb">
        <router-link class="novice-link" to="/changelog">Changelog</router-link><span>/</span><span>{{ entry.title }}</span>
      </nav>

      <article class="entry">
        <header>
          <div class="when">
            <changelog-tags v-if="tags.stage" :tags="tags.stage" />
            <time :datetime="entry.date">{{ formatDate(entry.date) }}</time>
          </div>
          <h1 class="page-title">{{ entry.title }}</h1>
          <!-- eslint-disable-next-line vue/no-v-html -- raw HTML in the Markdown is escaped (src/changelog.mjs) -->
          <p class="summary" v-html="toInlineHtml(entry.summary)" />
          <dl class="meta">
            <template v-for="facet in metaFacets" :key="facet.key">
              <dt>{{ facet.label }}</dt>
              <dd><changelog-tags :tags="tags[facet.key]" /></dd>
            </template>
            <dt>Share</dt>
            <dd><changelog-copy-link :url="`${SITE_URL}/changelog/${entry.slug}`" /></dd>
          </dl>
        </header>

        <div class="body">
          <p v-for="c in entry.corrections" :key="c.date + c.text" class="correction">
            <b>Correction, {{ formatDate(c.date) }}:</b> {{ c.text }}
          </p>
          <!-- eslint-disable-next-line vue/no-v-html -- raw HTML in the Markdown is escaped (src/changelog.mjs) -->
          <div v-html="toHtml(entry.details)" />
        </div>
      </article>

      <section v-if="page.earlier.length" class="earlier">
        <h2>Earlier updates</h2>
        <div>
          <changelog-timeline :entries="page.earlier">
            <router-link class="all novice-link" to="/changelog">All updates</router-link>
          </changelog-timeline>
        </div>
      </section>
    </template>

    <div v-else-if="!loading" class="missing">
      <h1 class="page-title">{{ failed ? "This update didn't load" : "We can't find that update" }}</h1>
      <p class="summary"><router-link to="/changelog">See all updates</router-link></p>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useHead } from '@unhead/vue';
import ChangelogCopyLink from '@/components/Changelog/ChangelogCopyLink.vue';
import ChangelogTags from '@/components/Changelog/ChangelogTags.vue';
import ChangelogTimeline from '@/components/Changelog/ChangelogTimeline.vue';
import { FACETS, formatDate, tagsOf, toHtml, toInlineHtml, toPlain } from '@/changelog.mjs';
import { SITE_URL, pageHead } from '@/companyPages.mjs';
import { useChangelog } from '@/composables/useChangelog.js';

defineOptions({ name: 'ChangelogEntryPage' });

const { page, loading, failed } = useChangelog();
const entry = computed(() => page.value?.entry);
const tags = computed(() => {
  const byKey = {};
  for (const t of entry.value ? tagsOf(entry.value) : []) (byKey[t.key] ||= []).push(t);
  return byKey;
});
const metaFacets = computed(() => FACETS.filter(({ key }) => key !== 'stage' && tags.value[key]));

useHead(() => {
  if (!entry.value) return loading.value || failed.value ? {} : { title: 'Page not found' };
  const { slug, title, summary } = entry.value;
  return pageHead(`/changelog/${slug}`, { title, description: toPlain(summary) });
});
</script>

<style scoped lang="scss">
.changelog-entry {
  max-width: 1160px;
  min-height: 60vh;
  margin: 0 auto;
  padding: 24px 24px 96px;
}

.crumbs {
  display: flex;
  gap: 8px;
  font-size: 13px;
  color: var(--ox-text-tertiary);

  a { color: inherit; text-decoration: none; &:hover { color: var(--ox-text-primary); } }
}

.entry {
  display: grid;
  grid-template-columns: 5fr 7fr;
  gap: 56px;
  padding: 56px 0 72px;
}

.when {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--ox-text-tertiary);
}

.page-title {
  margin: 14px 0 12px;
  font-size: 32px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ox-text-primary);
  text-wrap: balance;
}

.summary {
  margin: 0;
  font-size: 18px;
  line-height: 28px;
  color: var(--ox-text-tertiary);
}

.meta {
  margin: 36px 0 0;

  dt { margin-bottom: 6px; font-size: 13px; color: var(--ox-text-tertiary); }
  dd { margin: 0 0 18px; }
}

.body {
  font-size: 16px;
  line-height: 27px;
  color: var(--ox-text-primary);

  .correction {
    margin: 0 0 24px;
    padding: 12px 16px;
    border-radius: 8px;
    background: var(--ox-warning-bg);
  }

  :deep(p) { margin: 0 0 18px; }
  :deep(ul), :deep(ol) { margin: 0 0 18px; padding-left: 22px; }
  :deep(li) { margin-bottom: 8px; }
  :deep(code) {
    padding: 1px 5px;
    border: 1px solid var(--ox-border-default);
    border-radius: 4px;
    background: var(--ox-bg-subtle);
    font-family: var(--ox-font-mono);
    font-size: 0.86em;
    overflow-wrap: anywhere;
  }
}

.earlier {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 72px;
  padding-top: 64px;
  border-top: 1px solid var(--ox-border-default);

  h2 { font-size: 28px; font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; }
}

.all {
  font-size: 14px;
  font-weight: 500;
  color: var(--ox-text-primary);
}

.missing { padding: 72px 0; }

@media (max-width: 960px) {
  .changelog-entry { padding: 20px 20px 72px; }
  .entry { grid-template-columns: minmax(0, 1fr); gap: 32px; padding: 32px 0 48px; }
  .earlier { grid-template-columns: minmax(0, 1fr); gap: 32px; padding-top: 40px; }
}

@media (max-width: 700px) {
  .page-title { font-size: 28px; }
}
</style>
