<template>
  <v-row class="clinical-trial">
    <v-col cols="12" :md="showSidebar ? 8 : 12">
      <v-card variant="outlined" rounded class="bg-white">
        <v-tabs v-model="tab" bg-color="transparent">
          <v-tab value="details">Details</v-tab>
          <v-tab value="works">
            Works<span v-if="linkedWorksCount" class="tab-count">{{ filters.toPrecision(linkedWorksCount) }}</span>
          </v-tab>
          <v-tab v-if="investigators.length" value="investigators">
            Investigators<span class="tab-count">{{ filters.toPrecision(trial.investigators_count ?? investigators.length) }}</span>
          </v-tab>
          <v-tab v-if="sites.length" value="sites">
            Sites<span class="tab-count">{{ filters.toPrecision(trial.sites_count ?? sites.length) }}</span>
          </v-tab>
        </v-tabs>
        <v-divider />

        <v-window :model-value="tab">
          <!-- Details: the trial's facts, then the facet rows (conditions, sponsors, …) -->
          <v-window-item value="details">
            <div class="facts px-5 pt-5">
              <div v-for="fact in facts" :key="fact.label" class="fact">
                <div class="fact-label">{{ fact.label }}</div>
                <div class="fact-value">
                  <template v-if="fact.chip">
                    <span class="status-chip" :class="`status-${fact.tone}`">{{ fact.value }}</span>
                    <span v-if="fact.note" class="fact-note">{{ fact.note }}</span>
                  </template>
                  <template v-else-if="fact.links">
                    <span v-for="(l, i) in fact.links" :key="l.text">
                      <a v-if="l.href" :href="l.href" target="_blank" rel="noopener">{{ l.text }}</a>
                      <span v-else>{{ l.text }}</span>
                      <span v-if="l.note" class="fact-note">{{ l.note }}</span><span v-if="i < fact.links.length - 1">, </span>
                    </span>
                  </template>
                  <template v-else>
                    {{ fact.value }}<span v-if="fact.note" class="fact-note">{{ fact.note }}</span>
                  </template>
                </div>
              </div>
            </div>
            <div class="py-4">
              <entity-new :data="trial" type="clinical-trials" />
              <div v-for="note in outcomeNotes" :key="note" class="px-5 text-medium-emphasis text-body-2">{{ note }}</div>
            </div>
            <div v-if="arms.length || eligibilityText" class="px-5 pb-5">
              <div v-if="arms.length" class="sub-block">
                <div class="sub-title">Arms</div>
                <div v-for="arm in arms" :key="arm.label" class="arm">
                  <span class="arm-label">{{ arm.label }}</span>
                  <span v-if="arm.intervention_names?.length" class="arm-ints">{{ arm.intervention_names.join(', ') }}</span>
                </div>
              </div>
              <div v-if="eligibilityText" class="sub-block">
                <div class="sub-title">Who can join</div>
                <div>{{ eligibilityText }}</div>
              </div>
            </div>
          </v-window-item>

          <!-- Works: the papers that report the trial's results, and every work linked to it -->
          <v-window-item value="works">
            <div v-if="tab === 'works'">
              <div v-for="group in workGroups" :key="group.key" class="works-group">
                <div class="sub-title px-4 pt-4">
                  {{ group.label }}
                  <span class="tab-count">{{ filters.toPrecision(group.count) }}</span>
                  <router-link v-if="group.link" class="see-all" :to="group.link">View as search</router-link>
                </div>
                <div v-if="group.loading" class="pa-4"><v-progress-circular indeterminate size="20" width="2" /></div>
                <div v-else-if="group.failed" class="px-4 pb-3 text-medium-emphasis text-body-2">Couldn't load these works.</div>
                <template v-else>
                  <serp-results-list-item v-for="w in shownResults(group)" :key="w.id" :result="w" />
                  <div v-if="group.results.length > shownResults(group).length" class="px-4 pb-3">
                    <v-btn variant="text" size="small" @click="expanded[group.key] = true">
                      {{ group.results.length < group.count ? `Show the first ${group.results.length}` : `Show all ${group.results.length}` }}
                    </v-btn>
                  </div>
                </template>
              </div>
              <div v-if="worksLoading && !workGroups.some((g) => g.loading)" class="pa-4"><v-progress-circular indeterminate size="20" width="2" /></div>
              <div v-if="worksError && !worksLoading" class="pa-5 text-medium-emphasis">
                Couldn't load some of these works.
                <v-btn variant="text" size="small" @click="startLoadWorks(trial.id)">Try again</v-btn>
              </div>
              <div v-else-if="unlistedNote" class="pa-5 text-medium-emphasis">{{ unlistedNote }}</div>
              <div v-else-if="!workGroups.length && worksLoaded && !worksLoading" class="pa-5 text-medium-emphasis">
                OpenAlex has no works linked to this trial yet.
              </div>
            </div>
          </v-window-item>

          <!-- Investigators: authorship-shaped, matched to author profiles where we can -->
          <v-window-item value="investigators">
            <div v-if="tab === 'investigators' && investigatorsNote" class="px-4 pt-3 text-medium-emphasis text-body-2">
              {{ investigatorsNote }}
            </div>
            <v-table v-if="tab === 'investigators'" density="comfortable" class="trial-table">
              <thead>
                <tr><th>Investigator</th><th>Role</th><th>Institution</th></tr>
              </thead>
              <tbody>
                <tr v-for="(inv, i) in investigatorRows" :key="i">
                  <td>
                    <router-link v-if="inv.item?.id" :to="filters.entityZoomLink(inv.item.id)">{{ inv.item.display_name }}</router-link>
                    <span v-else>{{ inv.item?.display_name }}</span>
                  </td>
                  <td>{{ (inv.item?.contributor_roles || []).map(r => r.display_name).join(', ') }}</td>
                  <td>
                    <template v-if="inv.institutions?.length">
                      <span v-for="(inst, j) in inv.institutions" :key="inst.id || j">
                        <router-link v-if="inst.id" :to="filters.entityZoomLink(inst.id)">{{ inst.display_name }}</router-link>
                        <span v-else>{{ inst.display_name }}</span><span v-if="j < inv.institutions.length - 1">; </span>
                      </span>
                    </template>
                    <span v-else class="text-medium-emphasis">{{ (inv.raw_affiliation_strings || []).join('; ') }}</span>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>

          <!-- Sites: where the trial enrolls, by country, then each site -->
          <v-window-item value="sites">
            <div v-if="tab === 'sites'">
              <div class="country-summary px-4 pt-4 pb-2">
                <span v-for="c in siteCountries" :key="c.code" class="country-pill">
                  <router-link :to="filters.entityZoomLink(c.id)">{{ c.display_name }}</router-link>
                  <span v-if="c.count" class="tab-count">{{ c.count }}</span>
                </span>
              </div>
              <div v-if="sitesNote" class="px-4 pb-2 text-medium-emphasis text-body-2">{{ sitesNote }}</div>
              <v-table density="comfortable" class="trial-table">
                <thead>
                  <tr><th>Site</th><th>City</th><th>Country</th></tr>
                </thead>
                <tbody>
                  <tr v-for="(site, i) in visibleSites" :key="i">
                    <td>
                      <router-link v-if="orgItem(site)?.id" :to="filters.entityZoomLink(orgItem(site).id)">{{ orgItem(site).display_name }}</router-link>
                      <span v-else>{{ orgItem(site)?.display_name || '—' }}</span>
                    </td>
                    <td>{{ site.city || '' }}</td>
                    <td>{{ countryName(site.country_code) }}</td>
                  </tr>
                </tbody>
              </v-table>
              <div v-if="sites.length > visibleSites.length" class="pa-3 text-center">
                <v-btn variant="text" size="small" @click="sitesShown += 200">
                  Show more ({{ (sites.length - visibleSites.length).toLocaleString() }} left)
                </v-btn>
              </div>
            </div>
          </v-window-item>
        </v-window>
      </v-card>
    </v-col>

    <!-- Sidebar: the counts and the trial's dates in order -->
    <v-col v-if="showSidebar" cols="12" md="4">
      <v-card flat class="rounded-o px-4 pt-4 pb-3 sidebar">
        <div class="metrics">
          <div v-for="m in metrics" :key="m.label" class="metric">
            <div class="metric-value">{{ filters.toPrecision(m.value) }}</div>
            <div class="metric-label">{{ m.label }}</div>
          </div>
        </div>
        <div v-if="timeline.length" class="timeline mt-4">
          <div class="sub-title mb-2">Timeline</div>
          <div v-for="t in timeline" :key="t.label" class="timeline-row" :class="{ future: t.future }">
            <span class="timeline-dot" />
            <span class="timeline-label">{{ t.label }}</span>
            <span class="timeline-date">{{ t.date }}<span v-if="t.estimated" class="fact-note">estimated</span></span>
          </div>
        </div>
      </v-card>
    </v-col>
  </v-row>
</template>

<script setup>
// The trial page's body (oxjob #3263): details, linked works, investigators and sites,
// with a sidebar of counts and dates.
import { ref, computed, watch, onMounted } from 'vue';
import filters from '@/filters';
import { api } from '@/api';
import { worksTrialFieldsVisible } from '@/featureFlags';
import { urlBase } from '@/apiConfig';
import * as openalexId from '@/openalexId';
import { worksByIdsUrl } from '@/composables/useCurationDescriptor';
import { countryItem, orgItem, investigatorItem } from '@/clinicalTrials/facets';
import { trialFacts, trialTimeline, eligibilitySummary, unlistedWorksNote } from '@/clinicalTrials/trialPage';
import { worksMerged } from '@/worksCorpus';
import EntityNew from '@/components/Entity/EntityNew.vue';
import SerpResultsListItem from '@/components/SerpResultsListItem.vue';

defineOptions({ name: 'ClinicalTrialBody' });

const props = defineProps({
  trial: { type: Object, required: true },
  showSidebar: { type: Boolean, default: true },
});
const tab = defineModel('tab', { type: String, default: 'details' });

const list = (v) => (Array.isArray(v) ? v : []);
const investigators = computed(() => list(props.trial.investigators));
const investigatorRows = computed(() => investigators.value.map((inv) => ({ ...inv, item: investigatorItem(inv) })));
const sites = computed(() => list(props.trial.sites));
const arms = computed(() => list(props.trial.arms));
const sitesShown = ref(200);
const visibleSites = computed(() => sites.value.slice(0, sitesShown.value));

const facts = computed(() => trialFacts(props.trial));
const timeline = computed(() => trialTimeline(props.trial));
const eligibilityText = computed(() => eligibilitySummary(props.trial.eligibility));

const countryName = (code) => (code ? countryItem(code)?.display_name : '');
const countryPill = (code, count) => ({ code, count, ...countryItem(code) });
// The record carries at most 100 sites, investigators and outcomes of each kind, each
// beside its full count (contract v1 on).
const capNote = (field, countField, noun) => {
  const shown = list(props.trial[field]).length;
  const total = props.trial[countField];
  return typeof total === 'number' && total > shown
    ? `The first ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${noun}.` : null;
};
const sitesTruncated = computed(() => (props.trial.sites_count || 0) > sites.value.length);
const sitesNote = computed(() => capNote('sites', 'sites_count', 'sites'));
const investigatorsNote = computed(() => capNote('investigators', 'investigators_count', 'investigators'));
const outcomeNotes = computed(() => [
  capNote('primary_outcomes', 'primary_outcomes_count', 'primary outcomes are listed'),
  capNote('secondary_outcomes', 'secondary_outcomes_count', 'secondary outcomes are listed'),
  capNote('other_outcomes', 'other_outcomes_count', 'other outcomes are listed'),
].filter(Boolean));
const siteCountries = computed(() => {
  // A truncated list can't count sites by country: list the trial's countries instead.
  if (sitesTruncated.value) return [...new Set(list(props.trial.countries).filter(Boolean))].map((code) => countryPill(code, null));
  const counts = new Map();
  for (const s of sites.value) {
    const code = s.country_code || s.institution?.country_code;
    if (code) counts.set(code, (counts.get(code) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([code, count]) => countryPill(code, count));
});

const metrics = computed(() => [
  { label: 'results works', one: 'results work', value: props.trial.results_works_count ?? 0 },
  { label: 'cited by', value: props.trial.cited_by_count ?? 0 },
  { label: 'enrollment', value: props.trial.enrollment },
  { label: 'sites', one: 'site', value: props.trial.sites_count ?? sites.value.length },
  { label: 'countries', one: 'country', value: props.trial.countries_distinct_count ?? list(props.trial.countries).length },
].filter((m) => m.value !== null && m.value !== undefined)
  .map((m) => (m.value === 1 && m.one ? { ...m, label: m.one } : m)));

// ---- linked works ----
// The record lists its results works by id; "All linked works" is the works filter
// clinical_trials.id, which matches every work that lists the trial (it answers 400 until
// the works side ships at launch, and the group stays away until then).
const WORK_LISTS = [
  { key: 'results', label: 'Results', field: 'results_works' },
];
const LIST_FETCH = 50; // shortcut: the first 50 of each list; "View as search" shows up to 100
const shortWorkId = (id) => openalexId.toDisplayFormat(id, 'short');
const NO_LINKED = { count: 0, results: [] };
const loaded = ref({}); // group key -> works, or null when its fetch failed
const linked = ref(NO_LINKED);
const worksFor = ref(null); // the trial whose works are in loaded/linked
const worksError = ref(false);
const worksLoading = ref(false);
// Each group shows its first 5 works until opened.
const expanded = ref({});
const shownResults = (group) => (expanded.value[group.key] ? group.results : group.results.slice(0, 5));
const worksLoaded = computed(() => worksFor.value === props.trial.id);

// cited_by_count counts every work that lists the trial, once (contract v3).
const linkedWorksCount = computed(() => props.trial.cited_by_count
  ?? WORK_LISTS.reduce((n, g) => n + list(props.trial[g.field]).length, 0));

// Results works as a search: the works filter for this trial's yeses once the works API
// serves it (Launch B), until then the list's own ids (the API takes up to 100 OR'd values).
function resultsWorksLink(ids) {
  const filter = worksTrialFieldsVisible()
    ? `clinical_trials.id:${shortWorkId(props.trial.id)},clinical_trials.reports_results:true`
    : ids.length <= 100 && `ids.openalex:${ids.map(shortWorkId).join('|')}`;
  return filter ? { name: 'Serp', params: { entityType: 'works' }, query: worksMerged() ? { filter } : { filter, include_xpac: 'true' } } : null;
}

const workGroups = computed(() => {
  const groups = WORK_LISTS
    .filter((g) => list(props.trial[g.field]).length)
    .map((g) => {
      const ids = list(props.trial[g.field]);
      const results = worksLoaded.value ? loaded.value[g.key] : undefined;
      return {
        key: g.key,
        label: g.label,
        count: ids.length,
        results: results || [],
        // A list still missing while a load runs (the first or a Try again) shows the spinner.
        loading: worksLoading.value && !results,
        failed: worksLoaded.value && !worksLoading.value && results === null,
        link: resultsWorksLink(ids),
      };
    });
  if (worksLoaded.value && linked.value.count) {
    groups.push({
      key: 'linked', label: 'All linked works', count: linked.value.count, results: linked.value.results,
      loading: false, failed: false, link: filters.entityWorksLink(props.trial.id),
    });
  }
  return groups;
});

// Until the works API serves clinical_trials.id (Launch B), works that only cite the trial
// are counted but can't be listed: say so, rather than "no works".
const unlistedNote = computed(() => (worksLoaded.value && !worksLoading.value && !linked.value.count
  ? unlistedWorksNote(linkedWorksCount.value, new Set(WORK_LISTS.flatMap((g) => list(props.trial[g.field]))).size) : null));

async function fetchWorks(trial) {
  let failed = false;
  const fetchList = async (g) => {
    const ids = list(trial[g.field]).slice(0, LIST_FETCH).map(shortWorkId);
    if (!ids.length) return [g.key, []];
    try {
      const resp = await api.getResultsList(`${worksByIdsUrl(urlBase.api, ids)}&sort=publication_date:desc`);
      return [g.key, resp?.results || []];
    } catch (e) {
      console.warn('[clinical trial] works list', g.key, e);
      failed = true;
      return [g.key, null];
    }
  };
  const fetchLinked = async () => {
    // The works filter clinical_trials.id is served from Launch B; ask for it only then.
    if (!worksTrialFieldsVisible()) return NO_LINKED;
    try {
      const resp = await api.getResultsList(`/works?filter=clinical_trials.id:${shortWorkId(trial.id)}${worksMerged() ? '' : '&include_xpac=true'}&per-page=10&sort=cited_by_count:desc`);
      return { count: resp?.meta?.count || 0, results: resp?.results || [] };
    } catch (e) {
      if (e?.response?.status !== 400) failed = true; // 400: not served yet
      return NO_LINKED;
    }
  };
  const [lists, all] = await Promise.all([Promise.all(WORK_LISTS.map(fetchList)), fetchLinked()]);
  return { lists: Object.fromEntries(lists), linked: all, failed };
}

// One load at a time per trial, from the tab or the Try again button; a load for a trial
// the page has left is dropped (generation).
let generation = 0;
let loadingFor = null;
function startLoadWorks(trialId) {
  if (!trialId || loadingFor === trialId) return;
  loadingFor = trialId;
  const gen = ++generation;
  worksLoading.value = true;
  fetchWorks(props.trial).then((got) => {
    if (gen !== generation || props.trial.id !== trialId) return;
    loaded.value = got.lists;
    linked.value = got.linked;
    worksError.value = got.failed;
    worksFor.value = trialId;
  }).finally(() => {
    if (gen !== generation) return;
    loadingFor = null;
    worksLoading.value = false;
  });
}

// A new trial in the same page: forget the last one's works and open state.
watch(() => props.trial?.id, () => {
  generation++;
  loadingFor = null;
  worksLoading.value = false;
  loaded.value = {};
  linked.value = NO_LINKED;
  expanded.value = {};
  sitesShown.value = 200;
  worksFor.value = null;
  worksError.value = false;
});

// Load on opening the Works tab; a load that failed tries again on the next opening.
// A page opened on ?tab=works loads once mounted: never on the server (a server render
// calls no API) and never during hydration (the loading state would differ from the
// server's HTML).
function maybeLoadWorks() {
  const id = props.trial?.id;
  if (tab.value !== 'works' || !id || (worksFor.value === id && !worksError.value)) return;
  startLoadWorks(id);
}
onMounted(maybeLoadWorks);
watch(() => [tab.value, props.trial?.id], maybeLoadWorks);

// A tab this trial doesn't have (a ?tab=sites link to a trial with no sites) shows Details.
watch(() => [tab.value, investigators.value.length, sites.value.length], ([t, nInv, nSites]) => {
  if ((t === 'investigators' && !nInv) || (t === 'sites' && !nSites)) tab.value = 'details';
}, { immediate: true });
</script>

<style scoped>
.tab-count { margin-left: 6px; color: rgba(0, 0, 0, 0.5); font-size: 0.85em; font-weight: 400; }
.facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 16px 24px; }
.fact-label { font-size: 12px; color: rgba(0, 0, 0, 0.55); margin-bottom: 2px; }
.fact-value { font-size: 14px; line-height: 1.4; }
.fact-value a { color: inherit; text-decoration: underline; text-decoration-color: rgba(0, 0, 0, 0.25); }
.fact-note { margin-left: 6px; font-size: 12px; color: rgba(0, 0, 0, 0.5); }
.status-chip { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 13px; }
.status-active { background: #e6f4ea; color: #1e6b34; }
.status-done { background: #e8eef9; color: #234a8a; }
.status-stopped { background: #fbeaea; color: #8a2323; }
.status-unknown { background: #f1f1f1; color: #555; }
.sub-block { margin-top: 16px; }
.sub-title { font-size: 13px; font-weight: 600; color: rgba(0, 0, 0, 0.75); }
.arm { padding: 4px 0; font-size: 14px; }
.arm-label { font-weight: 500; }
.arm-ints { margin-left: 8px; color: rgba(0, 0, 0, 0.65); }
.works-group + .works-group { border-top: 1px solid rgba(0, 0, 0, 0.08); }
.see-all { float: right; font-weight: 400; font-size: 13px; cursor: pointer; }
.trial-table th { font-size: 12px !important; color: rgba(0, 0, 0, 0.55) !important; font-weight: 500 !important; }
.trial-table td { font-size: 14px; }
.trial-table a { color: inherit; }
.country-pill { display: inline-flex; align-items: baseline; margin: 0 14px 6px 0; font-size: 14px; }
.country-pill a { color: inherit; }
.sidebar .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 12px; }
.metric-value { font-size: 22px; font-weight: 500; line-height: 1.1; }
.metric-label { font-size: 12px; color: rgba(0, 0, 0, 0.55); }
.timeline-row { display: flex; align-items: center; gap: 8px; padding: 5px 0; font-size: 14px; }
.timeline-dot { width: 8px; height: 8px; border-radius: 50%; background: #234a8a; flex: none; }
.timeline-row.future .timeline-dot { background: transparent; border: 1.5px solid #234a8a; }
.timeline-label { flex: 1; color: rgba(0, 0, 0, 0.7); }
.timeline-date { font-variant-numeric: tabular-nums; }
</style>
