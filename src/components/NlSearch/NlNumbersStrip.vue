<template>
  <!-- The numbers strip (oxjob #3093 part 3): what the list's works add up to, counted from their records
       (nlNumbers.js). Each number opens its own table. It never reads a paper, and says so. -->
  <div class="nl-strip">
    <div class="nl-strip-figs">
      <button type="button" class="nl-fig" :disabled="!totals?.oql" @click="open(totals?.oql)">
        <b>{{ fmt(worksN) }}</b> {{ noun }}
      </button>
      <span class="nl-dot">·</span>
      <button type="button" class="nl-fig" :disabled="!totals?.oql" @click="open(totals?.oql)">
        <b>{{ fmt(totals?.citations) }}</b> citations
      </button>
      <span class="nl-dot">·</span>
      <button type="button" class="nl-fig" :disabled="!authors?.oql" @click="open(authors?.oql)">
        <b>{{ fmt(authors?.value, authors?.approx) }}</b> authors
      </button>
      <span class="nl-dot">·</span>
      <button type="button" class="nl-fig" :disabled="!institutions?.oql" @click="open(institutions?.oql)">
        <b>{{ fmt(institutions?.value, institutions?.approx) }}</b> institutions
      </button>
    </div>
    <div class="nl-strip-note">Counted from these works' records. No paper was read.</div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/api';
import { url } from '@/url';
import { STRIP_PARTS, stripOqos, stripNoun, readPart } from '@/components/NlSearch/nlNumbers';
import { oqlForPageUrl } from '@/components/NlSearch/nlChat';

defineOptions({ name: 'NlNumbersStrip' });

const props = defineProps({
  // The list's set of works, as nlNumbers.stripBase gives it (no order); the parent shows this only when it isn't null.
  base: { type: Object, required: true },
  // The list's own count, shown until the totals arrive.
  count: { type: Number, default: null },
});

const router = useRouter();
const totals = ref(null);
const authors = ref(null);
const institutions = ref(null);
const parts = { totals, authors, institutions };

// One set of answers per set of works: moving between pages, or List and Table, never refetches.
// shortcut: an unbounded session Map; a session asks dozens of questions, not thousands.
const cache = new Map();
let current = 0;
watch(() => JSON.stringify(props.base), (key) => {
  const seq = ++current;
  for (const p of STRIP_PARTS) parts[p].value = null;
  if (!cache.has(key)) {
    const oqos = stripOqos(props.base);
    cache.set(key, Object.fromEntries(STRIP_PARTS.map((p) => {
      const q = api.executeOqo(oqos[p], { per_page: 1 }).then((data) => readPart(p, data));
      q.catch(() => cache.delete(key));   // a failure is retried next time, never kept
      return [p, q];
    })));
  }
  const pending = cache.get(key);
  for (const p of STRIP_PARTS) {
    pending[p].then((v) => { if (seq === current) parts[p].value = v; }).catch(() => {});
  }
}, { immediate: true });

const worksN = computed(() => totals.value?.works ?? props.count);
const noun = computed(() => stripNoun(props.base, worksN.value));

function fmt(n, approx) {
  if (n == null) return '…';
  // exact, never rounded: a rounded count reads as a different count (14,050 for 14,051)
  return `${approx ? 'about ' : ''}${Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function open(oql) {
  if (oql) url.pushToRoute(router, { name: 'OqlQuery', query: { oql: oqlForPageUrl(oql) } });
}
</script>

<style scoped>
.nl-strip {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.nl-strip-figs {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  font-size: 14px;
  color: rgba(0, 0, 0, 0.6);
}
.nl-fig {
  font: inherit;
  color: inherit;
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
  white-space: nowrap;
}
.nl-fig b {
  color: rgba(0, 0, 0, 0.87);
  font-weight: 600;
}
.nl-fig:hover:not(:disabled) b {
  text-decoration: underline;
}
.nl-fig:disabled {
  cursor: default;
}
.nl-dot {
  color: rgba(0, 0, 0, 0.3);
}
.nl-strip-note {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.45);
}
</style>
