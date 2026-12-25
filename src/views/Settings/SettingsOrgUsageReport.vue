<template>
  <div class="usage-report">
    <div v-if="loading" class="d-flex justify-center align-center" style="height: 200px;">
      <v-progress-circular indeterminate color="primary" size="48" />
    </div>

    <v-alert v-else-if="error" type="error" variant="tonal">{{ error }}</v-alert>

    <!-- One page to print or save as a PDF: /settings/org-usage?view=summary -->
    <OrgUsageSummary v-else-if="report && route.query.view === 'summary'" :report="report" />

    <template v-else-if="report">
      <div class="d-flex flex-wrap align-start justify-space-between ga-4 mb-2">
        <div>
          <h1 class="text-h5 font-weight-bold">Usage</h1>
          <p class="text-body-2 text-medium-emphasis mt-1">
            {{ report.organization.name }}<template v-if="report.organization.plan_name">, {{ report.organization.plan_name }} plan</template>.
            <template v-if="report.updated_at">Updated {{ dayLabel(report.updated_at) }}.</template>
          </p>
        </div>
        <div class="d-flex ga-2">
          <v-btn variant="outlined" class="text-none" :loading="downloading" @click="downloadCsv">Download CSV</v-btn>
          <v-btn v-if="hasSummary" variant="outlined" class="text-none" :active="false" :to="summaryLink">Yearly summary</v-btn>
        </div>
      </div>

      <v-alert v-if="!planMonths.length" type="info" variant="tonal" class="mt-6">
        Your first figures appear here within a day.
      </v-alert>

      <SettingsSection title="What your plan pays for">
        <div class="pa-5">
          <template v-if="report.plan_use.today">
            <CreditProgressBar
              v-for="(key, i) in report.plan_use.today.keys"
              :key="i"
              :used="key.used_usd"
              :total="key.budget_usd"
              :countdown="true"
              :label="'Today\'s budget'"
              :collection="keyLabel(i)"
              :summary="`${usd(Math.max(0, key.budget_usd - key.used_usd))} left of ${usd(key.budget_usd)} today`"
              class="mb-4"
            />
          </template>
          <p v-else class="text-body-2">Daily budget: {{ usd(report.plan_use.daily_budget_usd) }} for each organization key.</p>

          <table v-if="planMonths.length" class="usage-table">
            <thead>
              <tr>
                <th>Month</th>
                <th class="number">API requests your plan pays for</th>
                <th class="number">At list prices</th>
                <th class="number">Affiliation corrections</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in planMonths" :key="m.from">
                <td>{{ m.so_far ? `${monthLabel(m.from)}, so far` : periodLabel(m) }}</td>
                <td class="number">{{ count(m.requests) }}</td>
                <td class="number">{{ usd(m.usd) }}</td>
                <td class="number">{{ count(m.affiliation_fixes) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="report.plan_use.high_volume_keys" class="text-body-2 text-medium-emphasis mt-3">
            Requests on your organization's key and on the high-volume user keys an owner assigned, added together.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection title="How your people use OpenAlex">
        <div class="pa-5">
          <p class="text-body-2 mb-4">
            Searching openalex.org and using a personal API key are free for everyone. This is how much of that comes
            from people at your organization. Finished months only.
          </p>

          <div v-for="use in peopleUse" :key="use.measure" class="people-use">
            <h4 class="usage-subhead">{{ use.title }}</h4>
            <table v-if="use.figures.length" class="usage-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th v-for="[field, name] in use.columns" :key="field" class="number">{{ name }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="f in use.figures" :key="f.from">
                  <td>{{ periodLabel(f) }}<span v-if="f.estimated && f.status === 'shown'" class="estimate">estimate</span></td>
                  <td v-if="f.status === 'too_few'" :colspan="use.columns.length" class="number text-medium-emphasis">{{ tooFew }}</td>
                  <template v-else>
                    <td v-for="[field] in use.columns" :key="field" class="number">{{ count(f[field]) }}</td>
                  </template>
                </tr>
              </tbody>
            </table>
            <p v-else class="text-body-2 text-medium-emphasis">The first figures come after {{ monthLabel(report.people_use_from) }} ends.</p>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection v-if="report.unmatched_subdomains.length" title="Addresses you may want to add">
        <div class="pa-5 text-body-2">
          <p>
            At least {{ report.min_people }} people have an account at each of these addresses, and none of them count
            here yet: <strong>{{ report.unmatched_subdomains.join(', ') }}</strong>.
          </p>
          <p class="mt-2">
            If they are part of your organization, an owner can add them to its domains in
            <router-link to="/settings/org-profile">General</router-link>. Their use counts from that month on.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection title="How we count">
        <ul class="usage-notes pa-5">
          <li><strong>Who counts:</strong> people who are signed in and belong to your organization. We can't see where anyone else works, so real use is higher.</li>
          <li><strong>A search</strong> is a new set of results. Turning pages, re-sorting and reloading within 30 seconds don't count.</li>
          <li><strong>A work page</strong> counts each time someone opens one. "Unique works" counts a work once per person per hour.</li>
          <li><strong>At least {{ report.min_people }} people</strong> are behind every figure about people. A quieter month is added to the next one until there are enough.</li>
          <li v-if="hasEstimates"><strong>Estimates:</strong> for months before we counted on the site itself, we worked the figures out from our request log. Work pages come out too low there.</li>
          <li v-if="report.log_gaps.length"><strong>Missing days:</strong> our request log lost {{ report.log_gaps.map(dayLabel).join(', ') }}, so figures for those months are too low.</li>
          <li><strong>What we keep:</strong> monthly totals. The notes behind them, of who searched and which works they opened, are deleted after about three months. They never say what anyone searched for.</li>
        </ul>
      </SettingsSection>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import { count, dayLabel, monthLabel, newestFirst, periodLabel, usd, yearSummary } from '@/usageReport';
import { downloadBlob } from '@/utils/csvExport';
import CreditProgressBar from '@/components/Credits/CreditProgressBar.vue';
import OrgUsageSummary from '@/components/Organization/OrgUsageSummary.vue';
import SettingsSection from '@/components/Settings/SettingsSection.vue';

// The usage report for a subscribing organization (oxjob #3827). Dark: users-api answers 404 without the feature.
defineOptions({ name: 'SettingsOrgUsageReport' });

useHead({ title: 'Usage' });

const store = useStore();
const route = useRoute();

const report = ref(null);
const loading = ref(true);
const error = ref('');
const downloading = ref(false);

// ?org=<id>: another organization's report, for site admins (users-api refuses anyone else).
const organizationId = computed(() => route.query.org || store.state.user.organizationId);
const reportUrl = (id) => `${urlBase.userApi}/organizations/${encodeURIComponent(id)}/usage-report`;

const planMonths = computed(() => newestFirst(report.value.plan_use.months));
// Each kind of use has its own table: the five-person rule can give them different periods.
const PEOPLE_USE = [
  { measure: 'searches', title: 'Searches on openalex.org', columns: [['searches', 'Searches'], ['people', 'People']] },
  { measure: 'works', title: 'Works opened on openalex.org', columns: [['work_views', 'Work pages opened'], ['unique_works', 'Unique works'], ['people', 'People']] },
  { measure: 'personal_keys', title: 'Personal API keys', columns: [['api_requests', 'Requests'], ['people', 'People']] },
];
const peopleUse = computed(() => PEOPLE_USE.map((use) => ({ ...use, figures: newestFirst(report.value.people_use[use.measure]) })));
const hasEstimates = computed(() => peopleUse.value.some((use) => use.figures.some((f) => f.estimated)));
const hasSummary = computed(() => !!yearSummary(report.value));
const summaryLink = computed(() => ({ query: { ...route.query, view: 'summary' } }));
const tooFew = computed(() => `Fewer than ${report.value.min_people} people so far`);

const keyLabel = (i) => (report.value.plan_use.today.keys.length > 1 ? `Organization key ${i + 1}` : "Your organization's key");

async function downloadCsv() {
  downloading.value = true;
  try {
    const resp = await axios.get(reportUrl(report.value.organization.id), {      // the report on screen, whatever the URL says now
      ...axiosConfig({ userAuth: true }), params: { format: 'csv' }, responseType: 'blob',
    });
    downloadBlob(resp.data, `openalex-usage-${new Date().toISOString().slice(0, 10)}.csv`);
  } catch {
    store.commit('snackbar', "Sorry, the download didn't work. Please try again.");
  } finally {
    downloading.value = false;
  }
}

watch(organizationId, async (id) => {
  report.value = null;
  error.value = id ? '' : 'You are not part of an organization.';
  loading.value = !!id;
  if (!id) return;
  let loaded = null, problem = '';
  try {
    loaded = (await axios.get(reportUrl(id), axiosConfig({ userAuth: true }))).data;
  } catch (e) {
    problem = e?.response?.data?.message || "Sorry, the report didn't load. Please try again.";
  }
  if (id !== organizationId.value) return;      // another organization was asked for meanwhile
  report.value = loaded;
  error.value = problem;
  loading.value = false;
}, { immediate: true });
</script>

<style scoped>
.usage-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.usage-table th {
  font-size: 12px;
  font-weight: 500;
  color: #6B6B6B;
  text-align: left;
  vertical-align: bottom;
}

.usage-table th,
.usage-table td {
  padding: 10px 12px 10px 0;
  border-bottom: 1px solid #F0F0F0;
}

.usage-table tr:last-child td {
  border-bottom: none;
}

.usage-table .number {
  text-align: right;
  font-variant-numeric: tabular-nums;
  padding: 10px 0 10px 12px;
}

.people-use + .people-use {
  margin-top: 24px;
}

.usage-subhead {
  font-size: 14px;
  font-weight: 500;
  color: #1A1A1A;
}

.estimate {
  margin-left: 8px;
  font-size: 12px;
  color: #6B6B6B;
}

.usage-notes {
  list-style: none;
  font-size: 14px;
  line-height: 1.5;
}

.usage-notes li + li {
  margin-top: 8px;
}
</style>
