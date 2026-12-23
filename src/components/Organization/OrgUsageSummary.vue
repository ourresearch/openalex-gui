<template>
  <div class="usage-summary">
    <div class="d-flex justify-space-between align-center mb-8 no-print">
      <router-link :to="{ query: { ...route.query, view: undefined } }" class="text-body-2">Back to usage</router-link>
      <v-btn variant="outlined" class="text-none" @click="print">Print or save as PDF</v-btn>
    </div>

    <template v-if="year">
      <img src="/brand-assets/openalex-lockup.png" alt="OpenAlex" class="summary-logo" />
      <h1 class="text-h5 font-weight-bold mt-6">{{ report.organization.name }}: OpenAlex use, {{ periodLabel(year) }}</h1>
      <p class="text-body-2 text-medium-emphasis mt-1">
        {{ report.organization.plan_name }} plan<template v-if="report.organization.plan_expires_at">, runs to {{ dayLabel(report.organization.plan_expires_at) }}</template>
      </p>

      <h2 class="summary-head">What the plan paid for</h2>
      <dl class="summary-figures">
        <div><dd>{{ count(year.requests) }}</dd><dt>API requests on the organization's key, {{ usd(year.usd) }} at list prices</dt></div>
        <div><dd>{{ count(year.affiliation_fixes) }}</dd><dt>affiliation corrections made by its members</dt></div>
      </dl>

      <h2 class="summary-head">How its people used OpenAlex</h2>
      <dl class="summary-figures">
        <template v-if="known(year.searches)">
          <div><dd>{{ count(year.searches.searches) }}</dd><dt>searches on openalex.org</dt></div>
          <div v-if="year.searches.most_people"><dd>{{ count(year.searches.most_people) }}</dd><dt>people searching in the busiest {{ year.searches.months_each ? 'month' : 'period' }}</dt></div>
        </template>
        <div v-if="known(year.works)"><dd>{{ count(year.works.work_views) }}</dd><dt>work pages opened ({{ count(year.works.unique_works) }} unique works)</dt></div>
        <div v-if="known(year.personal_keys)"><dd>{{ count(year.personal_keys.api_requests) }}</dd><dt>API requests on people's own keys</dt></div>
      </dl>
      <p v-if="!MEASURES.some(([m]) => known(year[m]))" class="text-body-2">
        Fewer than {{ report.min_people }} people so far, so there are no figures to show yet.
      </p>

      <p class="summary-notes">
        Signed-in people who belong to {{ report.organization.name }} are counted; use by anyone else there is not, so
        real use is higher. Every figure about people has at least {{ report.min_people }} people behind it.
        <template v-if="year.searches.estimated || year.works.estimated"> Some website figures are estimates from our request log.</template>
        <template v-if="named('too_few').length"> Left out, with fewer than {{ report.min_people }} people: {{ named('too_few').join('; ') }}.</template>
        <template v-if="named('began_earlier').length"> Left out, because they began before this year: {{ named('began_earlier').join('; ') }}.</template>
      </p>
    </template>
    <p v-else class="text-body-2">The first summary comes after your first full month.</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { count, dayLabel, periodLabel, usd, yearSummary } from '@/usageReport';

// A year of an organization's use on one page, to print or save as a PDF (oxjob #3827).
defineOptions({ name: 'OrgUsageSummary' });

const props = defineProps({ report: { type: Object, required: true } });
const route = useRoute();

const year = computed(() => yearSummary(props.report));
const MEASURES = [['searches', 'searches'], ['works', 'work pages'], ['personal_keys', 'own API keys']];
const known = (measure) => measure.status !== 'too_few';
const named = (reason) => MEASURES.flatMap(([m, name]) => year.value[m][reason].map((period) => `${name}, ${period}`));
const print = () => window.print();
</script>

<style scoped>
.summary-logo {
  height: 28px;
}

.summary-head {
  font-size: 16px;
  font-weight: 500;
  margin-top: 32px;
}

.summary-figures > div {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid #E5E5E5;
}

.summary-figures dd {
  flex: 0 0 140px;
  font-size: 24px;
  font-weight: 600;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.summary-notes {
  margin-top: 24px;
  font-size: 13px;
  line-height: 1.5;
  color: #6B6B6B;
}
</style>

<!-- Printing: only the summary, without the site around it. -->
<style>
@media print {
  body:has(.usage-summary) :is(.settings-sidebar, .site-top-bar, .site-footer, header, footer, .no-print) {
    display: none !important;
  }

  body:has(.usage-summary) .settings-content {
    padding: 0;
  }
}
</style>
