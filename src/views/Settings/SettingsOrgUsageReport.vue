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
          <v-btn v-if="hasSummary" variant="outlined" class="text-none" :to="summaryLink">Yearly summary</v-btn>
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
                <th class="number">Requests on your organization's key</th>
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
        </div>
      </SettingsSection>

      <SettingsSection title="How your people use OpenAlex">
        <div class="pa-5">
          <p class="text-body-2 mb-4">
            Searching openalex.org and using a personal API key are free for everyone. This is how much of that comes
            from people at your organization. Finished months only.
          </p>

          <h4 class="usage-subhead">On openalex.org</h4>
          <table v-if="website.length" class="usage-table">
            <thead>
              <tr>
                <th>Period</th>
                <th class="number">Searches</th>
                <th class="number">Work pages opened</th>
                <th class="number">Unique works</th>
                <th class="number">People</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in website" :key="f.from">
                <td>{{ periodLabel(f) }}<span v-if="f.estimated && f.status === 'shown'" class="estimate">estimate</span></td>
                <td v-if="f.status === 'too_few'" colspan="4" class="number text-medium-emphasis">{{ tooFew }}</td>
                <template v-else>
                  <td class="number">{{ count(f.searches) }}</td>
                  <td class="number">{{ count(f.work_views) }}</td>
                  <td class="number">{{ count(f.unique_works) }}</td>
                  <td class="number">{{ count(f.people) }}</td>
                </template>
              </tr>
            </tbody>
          </table>
          <p v-else class="text-body-2 text-medium-emphasis">{{ firstFigures }}</p>

          <h4 class="usage-subhead mt-6">With their own API keys</h4>
          <table v-if="personalKeys.length" class="usage-table">
            <thead>
              <tr>
                <th>Period</th>
                <th class="number">Requests</th>
                <th class="number">People</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in personalKeys" :key="f.from">
                <td>{{ periodLabel(f) }}</td>
                <td v-if="f.status === 'too_few'" colspan="2" class="number text-medium-emphasis">{{ tooFew }}</td>
                <template v-else>
                  <td class="number">{{ count(f.api_requests) }}</td>
                  <td class="number">{{ count(f.people) }}</td>
                </template>
              </tr>
            </tbody>
          </table>
          <p v-else class="text-body-2 text-medium-emphasis">{{ firstFigures }}</p>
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
            <router-link to="/settings/org-profile">General</router-link>. Their use counts from then on.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection title="How we count">
        <ul class="usage-notes pa-5">
          <li><strong>Who counts:</strong> people who are signed in and belong to your organization. We can't see where anyone else works, so real use is higher.</li>
          <li><strong>A search</strong> is a new set of results. Turning pages, re-sorting and reloading within 30 seconds don't count.</li>
          <li><strong>A work page</strong> counts each time someone opens one. "Unique works" counts a work once per person per hour.</li>
          <li><strong>At least {{ report.min_people }} people</strong> are behind every figure about people. A quieter month is added to the next one until there are enough, so no figure points to anyone.</li>
          <li v-if="hasEstimates"><strong>Estimates:</strong> for months before we counted on the site itself, we worked the figures out from our request log. Work pages come out too low there.</li>
          <li><strong>What we keep:</strong> monthly totals. The note of who opened what is deleted after 90 days, and it never says what anyone searched for.</li>
        </ul>
      </SettingsSection>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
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
const reportUrl = computed(() => `${urlBase.userApi}/organizations/${encodeURIComponent(organizationId.value)}/usage-report`);

const planMonths = computed(() => newestFirst(report.value.plan_use.months));
const website = computed(() => newestFirst(report.value.people_use.website));
const personalKeys = computed(() => newestFirst(report.value.people_use.personal_keys));
const hasEstimates = computed(() => website.value.some((f) => f.estimated));
const hasSummary = computed(() => !!yearSummary(report.value));
const summaryLink = computed(() => ({ query: { ...route.query, view: 'summary' } }));
const tooFew = computed(() => `Fewer than ${report.value.min_people} people so far`);
const firstFigures = computed(() => `The first figures come after ${monthLabel(report.value.people_use_from)} ends.`);

const keyLabel = (i) => (report.value.plan_use.today.keys.length > 1 ? `Organization key ${i + 1}` : '');

async function downloadCsv() {
  downloading.value = true;
  try {
    const resp = await axios.get(reportUrl.value, {
      ...axiosConfig({ userAuth: true }), params: { format: 'csv' }, responseType: 'blob',
    });
    downloadBlob(resp.data, `openalex-usage-${new Date().toISOString().slice(0, 10)}.csv`);
  } catch {
    store.commit('snackbar', "Sorry, the download didn't work. Please try again.");
  } finally {
    downloading.value = false;
  }
}

onMounted(async () => {
  if (!organizationId.value) {
    error.value = 'You are not part of an organization.';
    loading.value = false;
    return;
  }
  try {
    report.value = (await axios.get(reportUrl.value, axiosConfig({ userAuth: true }))).data;
  } catch (e) {
    error.value = e?.response?.data?.message || "Sorry, the report didn't load. Please try again.";
  } finally {
    loading.value = false;
  }
});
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
