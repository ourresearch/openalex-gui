<template>
  <div class="fv-tab">
    <div class="text-body-2 text-medium-emphasis mb-3">
      Peers are the funders named on the most outputs in your top {{ topTopics.length }} topics. Gaps are topics your
      peers fund that you don't.
    </div>
    <div class="grid2 mb-4">
      <div class="panel">
        <bar-list title="Peer funders in your topics" :items="peers.items" :api="peers.url" :loading="loading" :csv-name="`peer-funders-${F}.csv`" />
      </div>
      <div class="panel">
        <bar-list title="Your top topics" :items="topTopics" :api="topicsUrl" :loading="loading" :csv-name="`top-topics-${F}.csv`" />
      </div>
    </div>
    <div class="panel">
      <bar-list title="Topics your peers fund that you don't" :items="gaps.items" :api="gaps.url" :loading="loadingGaps" :max="15"
                :csv-name="`topic-gaps-${F}.csv`" empty="No gaps: you appear in every topic your peers fund most." />
      <div class="text-caption text-medium-emphasis mt-1">Outputs naming any of the top {{ peerIds.length }} peers, by topic, where fewer than 3 outputs name you.</div>
    </div>
  </div>
</template>

<script setup>
// Funder view › Benchmark (oxjob #3033): peer funders in the same topics (works group_by funders.id within the
// funder's top topics) and the topics peers fund that this funder doesn't. All public API, every count linked.
import { ref, computed, watch } from 'vue';
import BarList from '@/components/FunderView/BarList.vue';
import { groupsOf, serpRoute } from '@/grantCuration/publicApi';
import { shortFunderId } from '@/grantCuration/ids';

defineOptions({ name: 'BenchmarkTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const F = computed(() => props.ctx.funderId.value);
const loading = ref(true);
const loadingGaps = ref(true);
const topTopics = ref([]);
const topicsUrl = ref('');
const peers = ref({ items: [] });
const peerIds = ref([]);
const gaps = ref({ items: [] });
const tid = (k) => String(k).split('/').pop();

async function load() {
  if (!F.value) return;
  loading.value = true;
  const mine = await groupsOf('works', `funders.id:${F.value}`, 'primary_topic.id');
  topicsUrl.value = mine.url;
  const top = mine.groups.slice(0, 5);
  topTopics.value = top.map((g) => ({ key: g.key, name: g.name, count: g.count, to: `/topics/${tid(g.key)}`,
    countTo: serpRoute('works', `funders.id:${F.value},primary_topic.id:${tid(g.key)}`) }));
  if (!top.length) { loading.value = false; loadingGaps.value = false; return; }
  const topicFilter = `primary_topic.id:${top.map((g) => tid(g.key)).join('|')}`;
  const p = await groupsOf('works', topicFilter, 'funders.id');
  const list = p.groups.filter((g) => shortFunderId(g.key) !== F.value);
  peers.value = { url: p.url, items: list.map((g) => ({ key: g.key, name: g.name, count: g.count, to: `/funders/${shortFunderId(g.key)}`,
    countTo: serpRoute('works', `${topicFilter},funders.id:${shortFunderId(g.key)}`) })) };
  peerIds.value = list.slice(0, 10).map((g) => shortFunderId(g.key));
  loading.value = false;
  loadGaps(mine.groups);
}

async function loadGaps(myGroups) {
  loadingGaps.value = true;
  if (!peerIds.value.length) { gaps.value = { items: [] }; loadingGaps.value = false; return; }
  const filter = `funders.id:${peerIds.value.join('|')}`;
  const g = await groupsOf('works', filter, 'primary_topic.id');
  const mineCount = Object.fromEntries(myGroups.map((x) => [x.key, x.count]));
  gaps.value = { url: g.url, items: g.groups.filter((x) => (mineCount[x.key] || 0) < 3).slice(0, 40).map((x) => ({
    key: x.key, name: x.name, count: x.count, extra: `you: ${mineCount[x.key] || 0}`, to: `/topics/${tid(x.key)}`,
    countTo: serpRoute('works', `${filter},primary_topic.id:${tid(x.key)}`) })) };
  loadingGaps.value = false;
}
watch(F, load, { immediate: true });
</script>

<style scoped>
.grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
</style>
