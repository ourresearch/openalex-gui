<template>
  <div class="changelog-tags">
    <router-link
      v-for="tag in tags"
      :key="tag.key + tag.value"
      class="tag novice-link"
      :class="{ 'is-stage': tag.key === 'stage' }"
      :to="{ path: '/changelog', query: toQuery({ [tag.key]: tag.value }) }"
    >{{ tag.value }}</router-link>
  </div>
</template>

<script setup>
import { toQuery } from '@/changelog.mjs';

defineOptions({ name: 'ChangelogTags' });

defineProps({
  // tagsOf(entry), or the ones of one kind
  tags: { type: Array, required: true },
});
</script>

<style scoped lang="scss">
.changelog-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag {
  padding: 1px 8px;
  border: 1px solid var(--ox-border-default);
  border-radius: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--ox-text-tertiary);
  text-decoration: none;

  &:hover { border-color: var(--ox-text-muted); color: var(--ox-text-primary); }

  &.is-stage {
    background: var(--ox-bg-muted);
    border-color: var(--ox-border-strong);
    color: var(--ox-text-primary);
  }
}
</style>
