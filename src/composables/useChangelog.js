// The changelog page's data: on the server from the request (server/middleware/02.changelog.ts), in the
// browser from /changelog.json.
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useAsyncData, useRequestEvent } from '#app';
import { tagRecordData, recordDataFor } from '@/ssr/recordData.js';
import { pageFor } from '@/changelog.mjs';

export function useChangelog() {
  const route = useRoute();
  const path = computed(() => route.path.replace(/\/$/, ''));
  const prefetched = import.meta.server ? useRequestEvent()?.context?.oxChangelog : null;
  const { data, error, status } = useAsyncData(
    () => `changelog:${path.value}`,
    async () => {
      const at = path.value;
      if (import.meta.server) return tagRecordData(at, prefetched);
      const { slug } = route.params;
      const res = await fetch('/changelog.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return tagRecordData(at, pageFor((await res.json()).entries, slug));
    },
  );
  return {
    page: computed(() => recordDataFor(data.value, path.value)),
    loading: computed(() => status.value === 'pending' || status.value === 'idle'),
    failed: computed(() => !!error.value),
  };
}
