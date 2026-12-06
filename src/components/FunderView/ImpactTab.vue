<template>
  <div class="fv-tab">
    <div class="grid2 mb-4">
      <div class="panel">
        <bar-list title="Follow-on funding: other funders' grants to your awardees" :items="followOn.items" :api="followOn.url" :loading="loading"
                  :csv-name="`follow-on-funding-${F}.csv`" empty="None of your awardees' profiles hold other funders' grants yet." />
        <div class="text-caption text-medium-emphasis mt-1">
          Grants from other funders that name one of your {{ fmt(awardeeCount) }} best-linked awardees as an investigator
          <span v-if="followOnTotal !== null">(<api-number :value="followOnTotal" :to="serpRoute('awards', followOnFilter)" :api="followOn.url" /> grants)</span>.
        </div>
      </div>
      <div class="panel">
        <bar-list title="Co-funders: who else funds the same outputs" :items="coFunders.items" :api="coFunders.url" :loading="loading"
                  :csv-name="`co-funders-${F}.csv`" />
      </div>
    </div>

    <div class="grid2 mb-4">
      <div class="panel">
        <bar-list title="Where the money went: grants by institution" :items="byInstitution.items" :api="byInstitution.url" :loading="loading"
                  :csv-name="`grants-by-institution-${F}.csv`" />
      </div>
      <div class="panel">
        <bar-list title="Grants by country" :items="byCountry.items" :api="byCountry.url" :loading="loading" :csv-name="`grants-by-country-${F}.csv`" />
        <div class="mt-4">
          <bar-list title="Amount by institution (USD)" :items="amountByInstitution" :loading="loadingAmounts" :csv-name="`amount-by-institution-${F}.csv`" />
          <div class="text-caption text-medium-emphasis mt-1">{{ amountNote }}</div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <span class="fv-h">Topics funded vs. topics published</span>
        <v-spacer />
        <csv-button :rows="topicRows" :columns="TOPIC_COLUMNS" :filename="`topics-funded-vs-published-${F}.csv`" />
      </div>
      <div class="text-caption text-medium-emphasis mb-2">
        Share of your grants in each topic, next to the share of the outputs naming you. A big gap means you fund more
        than you see published in that topic, or the reverse.
      </div>
      <div v-if="loading" class="py-2"><v-skeleton-loader type="text@6" /></div>
      <div v-else class="table-wrap">
        <table class="t">
          <thead><tr><th>Topic</th><th class="num">Grants</th><th class="num">% of grants</th><th class="num">Outputs</th><th class="num">% of outputs</th><th class="num">Gap</th></tr></thead>
          <tbody>
            <tr v-for="r in topicRows.slice(0, 25)" :key="r.key">
              <td><router-link :to="`/topics/${String(r.key).split('/').pop()}`">{{ r.name }}</router-link></td>
              <td class="num"><router-link :to="serpRoute('awards', `funder.id:${F},primary_topic.id:${String(r.key).split('/').pop()}`)">{{ fmt(r.grants) }}</router-link></td>
              <td class="num">{{ r.grantShare }}%</td>
              <td class="num"><router-link :to="serpRoute('works', `funders.id:${F},primary_topic.id:${String(r.key).split('/').pop()}`)">{{ fmt(r.outputs) }}</router-link></td>
              <td class="num">{{ r.outputShare }}%</td>
              <td class="num" :class="r.gap > 0 ? 'gap-pos' : 'gap-neg'">{{ r.gap > 0 ? '+' : '' }}{{ r.gap }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="text-caption mt-1">
        <a :href="topicUrls.awards" target="_blank" rel="noopener" @click.exact.prevent="$store.commit('openApiDialog', topicUrls.awards)">Grants query</a> ·
        <a :href="topicUrls.works" target="_blank" rel="noopener" @click.exact.prevent="$store.commit('openApiDialog', topicUrls.works)">Outputs query</a>
      </div>
    </div>
  </div>
</template>

<script setup>
// Funder view › Impact and outcomes (oxjob #3033), from the public API: follow-on funding (later grants to the same
// investigators, via investigators.author.id, #1847), co-funders (works group_by funders.id), where the money went
// (awards group_by institution and country; amounts summed from the most recent grants), topics funded vs published.
import { ref, computed, watch } from 'vue';
import BarList from '@/components/FunderView/BarList.vue';
import ApiNumber from '@/components/FunderView/ApiNumber.vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';
import { countOf, groupsOf, listOf, serpRoute, fmt, pct } from '@/grantCuration/publicApi';
import { shortFunderId, shortAuthorId } from '@/grantCuration/ids';

defineOptions({ name: 'ImpactTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const F = computed(() => props.ctx.funderId.value);
const loading = ref(true);
const loadingAmounts = ref(true);
const followOn = ref({ items: [] });
const followOnFilter = ref('');
const followOnTotal = ref(null);
const awardeeCount = ref(0);
const coFunders = ref({ items: [] });
const byInstitution = ref({ items: [] });
const byCountry = ref({ items: [] });
const amountByInstitution = ref([]);
const amountNote = ref('');
const topicRows = ref([]);
const topicUrls = ref({});
const TOPIC_COLUMNS = [
  { key: 'key', label: 'topic_id' }, { key: 'name', label: 'topic' }, { key: 'grants', label: 'grants' }, { key: 'grantShare', label: 'pct_grants' },
  { key: 'outputs', label: 'outputs' }, { key: 'outputShare', label: 'pct_outputs' }, { key: 'gap', label: 'gap_points' },
];

async function load() {
  if (!F.value) return;
  loading.value = true;
  const [inv, co, inst, ctry, gt, wt, gTotal, wTotal] = await Promise.all([
    groupsOf('awards', `funder.id:${F.value}`, 'investigators.author.id'),
    groupsOf('works', `funders.id:${F.value}`, 'funders.id'),
    groupsOf('awards', `funder.id:${F.value}`, 'institution_awarded.id'),
    groupsOf('awards', `funder.id:${F.value}`, 'institution_awarded.country_code'),
    groupsOf('awards', `funder.id:${F.value}`, 'primary_topic.id'),
    groupsOf('works', `funders.id:${F.value}`, 'primary_topic.id'),
    countOf('awards', `funder.id:${F.value}`),
    countOf('works', `funders.id:${F.value}`),
  ]);
  // Follow-on: the 50 awardees with the most grants from you (an OR filter takes up to 50 values).
  const authors = inv.groups.map((g) => shortAuthorId(g.key)).filter(Boolean).slice(0, 50);
  awardeeCount.value = authors.length;
  if (authors.length) {
    followOnFilter.value = `investigators.author.id:${authors.join('|')},funder.id:!${F.value}`;
    const [fo, foCount] = await Promise.all([groupsOf('awards', followOnFilter.value, 'funder.id'), countOf('awards', followOnFilter.value)]);
    followOnTotal.value = foCount.count;
    followOn.value = { url: fo.url, items: fo.groups.map((g) => ({ key: g.key, name: g.name, count: g.count,
      to: `/funders/${shortFunderId(g.key)}`, countTo: serpRoute('awards', `investigators.author.id:${authors.join('|')},funder.id:${shortFunderId(g.key)}`) })) };
  } else {
    followOn.value = { items: [] };
  }
  coFunders.value = { url: co.url, items: co.groups.filter((g) => shortFunderId(g.key) !== F.value).map((g) => ({ key: g.key, name: g.name, count: g.count,
    to: `/funders/${shortFunderId(g.key)}`, countTo: serpRoute('works', `funders.id:${F.value},funders.id:${shortFunderId(g.key)}`) })) };
  byInstitution.value = { url: inst.url, items: inst.groups.map((g) => ({ key: g.key, name: g.name, count: g.count,
    to: `/institutions/${String(g.key).split('/').pop()}`, countTo: serpRoute('awards', `funder.id:${F.value},institution_awarded.id:${String(g.key).split('/').pop()}`) })) };
  byCountry.value = { url: ctry.url, items: ctry.groups.map((g) => ({ key: g.key, name: g.name, count: g.count,
    countTo: serpRoute('awards', `funder.id:${F.value},institution_awarded.country_code:${String(g.key).split('/').pop()}`) })) };
  const outputs = Object.fromEntries(wt.groups.map((g) => [g.key, g]));
  const keys = [...new Set([...gt.groups.map((g) => g.key), ...wt.groups.slice(0, 50).map((g) => g.key)])];
  const grants = Object.fromEntries(gt.groups.map((g) => [g.key, g]));
  topicRows.value = keys.map((k) => {
    const gs = pct(grants[k]?.count || 0, gTotal.count) || 0;
    const os = pct(outputs[k]?.count || 0, wTotal.count) || 0;
    return { key: k, name: grants[k]?.name || outputs[k]?.name, grants: grants[k]?.count || 0, grantShare: gs, outputs: outputs[k]?.count || 0,
      outputShare: os, gap: Math.round((gs - os) * 10) / 10 };
  }).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  topicUrls.value = { awards: gt.url, works: wt.url };
  loading.value = false;
  loadAmounts();
}

async function loadAmounts() {
  loadingAmounts.value = true;
  const { results, count } = await listOf('awards', { filter: `funder.id:${F.value},amount_usd:>0`, select: 'amount_usd,lead_investigator', sort: 'start_year:desc' }, { max: 1000 });
  const by = {};
  results.forEach((a) => {
    const inst = a.lead_investigator?.institutions?.[0];
    const name = inst?.display_name || a.lead_investigator?.affiliation?.name || 'Unknown';
    const key = inst?.id || name;
    by[key] = by[key] || { key, name, count: 0 };
    by[key].count += Math.round(a.amount_usd || 0);
  });
  amountByInstitution.value = Object.values(by).sort((a, b) => b.count - a.count)
    .map((x) => ({ ...x, to: String(x.key).startsWith('https://openalex.org/I') ? `/institutions/${String(x.key).split('/').pop()}` : null }));
  amountNote.value = count > results.length
    ? `Summed over the ${fmt(results.length)} most recent of ${fmt(count)} grants with an amount; the API counts but doesn't sum.`
    : `Summed over all ${fmt(results.length)} grants with an amount.`;
  loadingAmounts.value = false;
}
watch(F, load, { immediate: true });
</script>

<style scoped>
.fv-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #5c5c5c; line-height: 1.4; }
.grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
.panel-head { display: flex; align-items: center; gap: 4px; }
.table-wrap { overflow-x: auto; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 6px 8px; border-bottom: 1px solid #eee; white-space: nowrap; }
.t td { padding: 5px 8px; border-bottom: 1px solid #f3f3f3; }
.t .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.t a { color: inherit; }
.gap-pos { color: #1b5e20; }
.gap-neg { color: #b71c1c; }
</style>
