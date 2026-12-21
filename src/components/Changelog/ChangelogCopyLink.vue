<template>
  <button type="button" class="copy-link" @click="copy">
    <v-icon size="14">{{ copied ? 'mdi-check' : 'mdi-link-variant' }}</v-icon>{{ copied ? 'Copied' : 'Copy link' }}
  </button>
</template>

<script setup>
import { ref } from 'vue';

defineOptions({ name: 'ChangelogCopyLink' });

const props = defineProps({
  url: { type: String, required: true },
});

const copied = ref(false);
async function copy() {
  await navigator.clipboard.writeText(props.url);
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 1500);
}
</script>

<style scoped lang="scss">
.copy-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--ox-border-default);
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ox-text-primary);

  &:hover { border-color: var(--ox-text-primary); }
}
</style>
