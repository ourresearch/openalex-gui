<template>
  <div>
    <funder-page-header :ctx="ctx" title="Funder view" kicker="Funder view">
      Everything you funded, what came of it, and what needs you. Every number opens the OpenAlex query behind it, and
      every list downloads as CSV.
    </funder-page-header>

    <template v-if="ctx.funderId.value">
      <v-tabs v-model="tab" density="compact" show-arrows class="fv-tabs mb-4">
        <v-tab v-for="t in TABS" :key="t.value" :value="t.value" class="text-none">{{ t.title }}</v-tab>
      </v-tabs>
      <keep-alive>
        <component :is="current" :key="`${tab}-${ctx.funderId.value}`" :ctx="ctx" @go="tab = $event" />
      </keep-alive>
    </template>
  </div>
</template>

<script setup>
// The funder view (oxjob #3033): a funder curator's dashboard, under Settings while it's in beta. Tabs follow the
// design (plan "Grant curation + the funder view", §5): Overview, Grants, Outputs, Researcher reporting, Inbox,
// Compliance, Impact, Benchmark, plus Data health with a fix-it link per row.
import { ref, computed, watch, defineAsyncComponent } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useHead } from '@unhead/vue';
import FunderPageHeader from '@/components/FunderView/FunderPageHeader.vue';
import { useFunderContext } from '@/grantCuration/useFunderContext';

defineOptions({ name: 'FunderView' });
useHead({ title: 'Funder view' });

const TABS = [
  { value: 'overview', title: 'Overview', component: defineAsyncComponent(() => import('@/components/FunderView/OverviewTab.vue')) },
  { value: 'grants', title: 'Grants', component: defineAsyncComponent(() => import('@/components/FunderView/PortfolioTab.vue')) },
  { value: 'outputs', title: 'Outputs', component: defineAsyncComponent(() => import('@/components/FunderView/OutputsTab.vue')) },
  { value: 'reporting', title: 'Researcher reporting', component: defineAsyncComponent(() => import('@/components/FunderView/ReportingTab.vue')) },
  { value: 'inbox', title: 'Inbox', component: defineAsyncComponent(() => import('@/components/FunderView/InboxTab.vue')) },
  { value: 'compliance', title: 'Compliance', component: defineAsyncComponent(() => import('@/components/FunderView/ComplianceTab.vue')) },
  { value: 'impact', title: 'Impact', component: defineAsyncComponent(() => import('@/components/FunderView/ImpactTab.vue')) },
  { value: 'benchmark', title: 'Benchmark', component: defineAsyncComponent(() => import('@/components/FunderView/BenchmarkTab.vue')) },
  { value: 'data-health', title: 'Data health', component: defineAsyncComponent(() => import('@/components/FunderView/DataHealthPanel.vue')) },
];

const route = useRoute();
const router = useRouter();
const ctx = useFunderContext();
const tab = ref(TABS.some((t) => t.value === route.query.tab) ? route.query.tab : 'overview');
const current = computed(() => TABS.find((t) => t.value === tab.value)?.component);
watch(tab, (t) => router.replace({ query: { ...route.query, tab: t === 'overview' ? undefined : t } }));
watch(() => route.query.tab, (t) => { if (t && TABS.some((x) => x.value === t)) tab.value = t; });
</script>

<style scoped>
.fv-tabs { border-bottom: 1px solid #e5e5e5; }
</style>
