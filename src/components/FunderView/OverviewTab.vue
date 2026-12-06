<template>
  <div class="fv-tab">
    <div class="tiles mb-6">
      <stat-tile v-for="t in tiles" :key="t.label" v-bind="t" :loading="loading" />
    </div>

    <div class="grid2 mb-6">
      <div class="panel"><year-bars title="Grants by start year" :buckets="grantsByYear.buckets" :api="grantsByYear.url" unit="grants"
                                   :loading="loading" :csv-name="`grants-by-year-${F}.csv`" /></div>
      <div class="panel"><year-bars title="Outputs by publication year" :buckets="worksByYear.buckets" :api="worksByYear.url" unit="outputs"
                                   :loading="loading" :csv-name="`outputs-by-year-${F}.csv`" /></div>
      <div class="panel">
        <year-bars title="Amount by start year (USD)" :buckets="amountByYear" unit="USD" :loading="loadingAmounts"
                   :csv-name="`amount-by-year-${F}.csv`" count-label="usd" />
        <div class="text-caption text-medium-emphasis mt-1">{{ amountNote }}</div>
      </div>
      <div class="panel">
        <year-bars title="Link coverage: outputs with one of your grant numbers" :buckets="coverage" percent unit="% of outputs"
                   :loading="loading" :csv-name="`link-coverage-${F}.csv`" count-label="with_grant_number" />
        <div class="text-caption text-medium-emphasis mt-1">Share of the outputs naming you, each year, that also carry one of your grants.</div>
      </div>
    </div>

    <div class="grid3">
      <div class="panel"><bar-list title="Grants by scheme" :items="byScheme.items" :api="byScheme.url" :loading="loading" :csv-name="`grants-by-scheme-${F}.csv`" /></div>
      <div class="panel"><bar-list title="Grants by funding type" :items="byType.items" :api="byType.url" :loading="loading" :csv-name="`grants-by-type-${F}.csv`" /></div>
      <div class="panel"><bar-list title="Outputs by type" :items="worksByType.items" :api="worksByType.url" :loading="loading" :csv-name="`outputs-by-type-${F}.csv`" /></div>
    </div>
  </div>
</template>

<script setup>
// Funder view › Overview (oxjob #3033), all from the public API: every number links to its query.
import { ref, computed, watch } from 'vue';
import StatTile from '@/components/FunderView/StatTile.vue';
import YearBars from '@/components/FunderView/YearBars.vue';
import BarList from '@/components/FunderView/BarList.vue';
import { countOf, groupsOf, listOf, serpRoute, pct, fmtPct, fmt } from '@/grantCuration/publicApi';

defineOptions({ name: 'OverviewTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const F = computed(() => props.ctx.funderId.value);
const loading = ref(true);
const loadingAmounts = ref(true);
const counts = ref({});
const grantsByYear = ref({ buckets: [] });
const worksByYear = ref({ buckets: [] });
const coverage = ref([]);
const byScheme = ref({ items: [] });
const byType = ref({ items: [] });
const worksByType = ref({ items: [] });
const amountByYear = ref([]);
const amountNote = ref('');
const thisYear = new Date().getFullYear();

const Q = computed(() => ({
  grants: ['awards', `funder.id:${F.value}`],
  grantsWithOutputs: ['awards', `funder.id:${F.value},funded_outputs_count:>0`],
  works: ['works', `funders.id:${F.value}`],
  worksWithGrant: ['works', `awards.funder_id:${F.value}`],
  oa: ['works', `funders.id:${F.value},open_access.is_oa:true`],
  top10: ['works', `funders.id:${F.value},citation_normalized_percentile.is_in_top_10_percent:true`],
  top1: ['works', `funders.id:${F.value},citation_normalized_percentile.is_in_top_1_percent:true`],
}));

const tile = (label, key, sub) => {
  const c = counts.value[key] || {};
  return { label, value: c.count ?? null, api: c.url, to: serpRoute(Q.value[key][0], Q.value[key][1]), sub };
};
const tiles = computed(() => {
  const n = (k) => counts.value[k]?.count;
  return [
    tile('Grants', 'grants'),
    tile('Grants with at least one output', 'grantsWithOutputs', `${fmtPct(pct(n('grantsWithOutputs'), n('grants')))} of grants`),
    tile('Outputs naming you', 'works'),
    tile('Outputs with one of your grants', 'worksWithGrant', `${fmtPct(pct(n('worksWithGrant'), n('works')))} of outputs`),
    tile('Open access outputs', 'oa', `${fmtPct(pct(n('oa'), n('works')))} of outputs`),
    tile('In the top 10% most cited', 'top10', `${fmtPct(pct(n('top10'), n('works')))} of outputs`),
    tile('In the top 1% most cited', 'top1', `${fmtPct(pct(n('top1'), n('works')))} of outputs`),
  ];
});

const yearBuckets = (groups, entity, filterFor, from) => groups
  .map((g) => ({ year: +g.key, count: g.count }))
  .filter((g) => g.year >= from && g.year <= thisYear + 1)
  .sort((a, b) => a.year - b.year)
  .map((g) => ({ label: String(g.year), count: g.count, to: serpRoute(entity, filterFor(g.year)) }));
const items = (groups, entity, filterFor) => groups.map((g) => ({
  key: g.key, name: g.name || 'Unknown', count: g.count, countTo: filterFor ? serpRoute(entity, filterFor(g.key)) : null,
}));

async function load() {
  if (!F.value) return;
  loading.value = true;
  const entries = Object.entries(Q.value);
  const results = await Promise.all(entries.map(([, [e, f]]) => countOf(e, f)));
  counts.value = Object.fromEntries(entries.map(([k], i) => [k, results[i]]));
  const [gy, wy, wgy, sch, typ, wt] = await Promise.all([
    groupsOf('awards', `funder.id:${F.value}`, 'start_year'),
    groupsOf('works', `funders.id:${F.value}`, 'publication_year'),
    groupsOf('works', `awards.funder_id:${F.value}`, 'publication_year'),
    groupsOf('awards', `funder.id:${F.value}`, 'funder_scheme'),
    groupsOf('awards', `funder.id:${F.value}`, 'funding_type'),
    groupsOf('works', `funders.id:${F.value}`, 'type'),
  ]);
  grantsByYear.value = { url: gy.url, buckets: yearBuckets(gy.groups, 'awards', (y) => `funder.id:${F.value},start_year:${y}`, thisYear - 30) };
  worksByYear.value = { url: wy.url, buckets: yearBuckets(wy.groups, 'works', (y) => `funders.id:${F.value},publication_year:${y}`, thisYear - 25) };
  const withGrant = Object.fromEntries(wgy.groups.map((g) => [+g.key, g.count]));
  coverage.value = worksByYear.value.buckets.map((b) => {
    const p = pct(withGrant[+b.label] || 0, b.count) || 0;
    return { label: b.label, count: withGrant[+b.label] || 0, value: p, pct: p, display: `${p}%`,
      to: serpRoute('works', `awards.funder_id:${F.value},publication_year:${b.label}`) };
  });
  byScheme.value = { url: sch.url, items: items(sch.groups, 'awards', (k) => `funder.id:${F.value},funder_scheme:${encodeURIComponent(k)}`) };
  byType.value = { url: typ.url, items: items(typ.groups, 'awards', (k) => `funder.id:${F.value},funding_type:${encodeURIComponent(k)}`) };
  worksByType.value = { url: wt.url, items: items(wt.groups, 'works', (k) => `funders.id:${F.value},type:${String(k).split('/').pop()}`) };
  loading.value = false;
  loadAmounts();
}

// The API counts but doesn't sum: amounts come from the most recent grants with an amount (up to 1,000).
async function loadAmounts() {
  loadingAmounts.value = true;
  const { results, count } = await listOf('awards', { filter: `funder.id:${F.value},amount_usd:>0`, select: 'amount_usd,start_year', sort: 'start_year:desc' }, { max: 1000 });
  const by = {};
  results.forEach((a) => { if (a.start_year) by[a.start_year] = (by[a.start_year] || 0) + (a.amount_usd || 0); });
  amountByYear.value = Object.keys(by).map(Number).sort((a, b) => a - b).filter((y) => y >= thisYear - 30)
    .map((y) => ({ label: String(y), count: Math.round(by[y]), display: `$${fmt(Math.round(by[y]))}` }));
  amountNote.value = count > results.length
    ? `Summed over the ${fmt(results.length)} most recent of ${fmt(count)} grants with an amount.`
    : `Summed over all ${fmt(results.length)} grants with an amount, converted to USD at the award date.`;
  loadingAmounts.value = false;
}
watch(F, load, { immediate: true });
</script>

<style scoped>
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }
.grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
</style>
