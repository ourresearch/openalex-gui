<template>
  <ol class="changelog-timeline">
    <li v-for="(entry, i) in entries" :key="entry.slug" class="row" :class="{ 'new-day': isNewDay(i) }">
      <time v-if="isNewDay(i)" class="date" :datetime="entry.date">{{ formatDate(entry.date) }}</time>
      <article class="card">
        <h2 class="entry-title">
          <router-link class="novice-link" :to="`/changelog/${entry.slug}`">{{ entry.title }}</router-link>
        </h2>
        <!-- eslint-disable-next-line vue/no-v-html -- raw HTML in the Markdown is escaped (src/changelog.mjs) -->
        <p class="summary" v-html="toInlineHtml(entry.summary)" />
        <changelog-tags :tags="tagsOf(entry)" />
      </article>
    </li>
  </ol>
  <div v-if="$slots.default" class="after"><slot /></div>
</template>

<script setup>
import ChangelogTags from './ChangelogTags.vue';
import { formatDate, tagsOf, toInlineHtml } from '@/changelog.mjs';

defineOptions({ name: 'ChangelogTimeline' });

const props = defineProps({
  entries: { type: Array, required: true },
});

const isNewDay = (i) => i === 0 || props.entries[i].date !== props.entries[i - 1].date;
</script>

<style scoped lang="scss">
.changelog-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
}

.row {
  --dot: 9px;
  position: relative;
  padding: 0 0 44px 148px;

  // The line, from this dot to the next.
  &::before {
    content: '';
    position: absolute;
    left: calc(var(--dot) / 2 - 0.5px);
    top: 14px;
    bottom: -8px;
    width: 1px;
    background: var(--ox-border-default);
  }

  &:last-child::before { display: none; }

  // The dot: filled where a new day starts, hollow within a day.
  &::after {
    content: '';
    position: absolute;
    left: 0;
    top: 8px;
    width: var(--dot);
    height: var(--dot);
    border-radius: 50%;
    border: 1px solid var(--ox-text-muted);
    background: var(--ox-bg-base);
  }

  &.new-day::after {
    background: var(--ox-text-primary);
    border-color: var(--ox-text-primary);
  }
}

.date {
  position: absolute;
  left: 24px;
  top: 0;
  font-size: 13px;
  line-height: 26px;
  color: var(--ox-text-tertiary);
}

.entry-title {
  margin: 0 0 4px;
  font-size: 18px;
  font-weight: 600;
  line-height: 26px;
  letter-spacing: -0.01em;

  a {
    color: var(--ox-text-primary);
    text-decoration: none;

    &:hover { text-decoration: underline; text-underline-offset: 3px; }
  }
}

.summary {
  margin: 0 0 10px;
  max-width: 620px;
  font-size: 15px;
  line-height: 24px;
  color: var(--ox-text-tertiary);
}

// What follows the list lines up with the cards.
.after { padding-left: 148px; }

@media (max-width: 700px) {
  .after { padding-left: 28px; }

  .row {
    padding: 0 0 36px 28px;

    &.new-day { padding-top: 28px; }
    &.new-day::after { top: 10px; }
    &.new-day::before { top: 16px; }
  }
}
</style>
