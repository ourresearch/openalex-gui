<template>
  <div>
    <router-link to="/settings/grants" class="text-body-2 text-medium-emphasis back-link">
      <v-icon size="14">mdi-chevron-left</v-icon> Grant reporting
    </router-link>

    <div v-if="loadingAward" class="pa-6 text-center">
      <v-progress-circular indeterminate size="24" width="2" color="grey" />
    </div>
    <v-card v-else-if="!award" variant="outlined" class="rounded-o pa-5 mt-3">This grant couldn't be found.</v-card>

    <template v-else>
      <v-card variant="outlined" class="rounded-o pa-5 mt-3 grant-head">
        <div class="text-caption text-medium-emphasis">
          {{ award.funder?.display_name }}<span v-if="award.funder_scheme"> · {{ award.funder_scheme }}</span>
        </div>
        <h1 class="text-h6 font-weight-bold grant-h1">{{ award.display_name || award.funder_award_id }}</h1>
        <dl class="facts text-body-2">
          <dt>Grant number</dt><dd>{{ award.funder_award_id }}</dd>
          <template v-if="grantDates(award)"><dt>Dates</dt><dd>{{ grantDates(award) }}</dd></template>
          <template v-if="grantAmount(award)"><dt>Amount</dt><dd>{{ grantAmount(award) }}</dd></template>
          <template v-if="leadName"><dt>Lead</dt><dd>{{ leadName }}</dd></template>
          <dt>Links</dt>
          <dd>
            <router-link :to="`/awards/${awardShortId}`">OpenAlex award page</router-link>
            <template v-if="award.landing_page_url"> · <a :href="award.landing_page_url" target="_blank" rel="noopener">Funder's record</a></template>
          </dd>
        </dl>
      </v-card>

      <v-tabs v-model="tab" density="compact" class="mt-4 entity-list-tabs">
        <v-tab value="linked">Linked outputs <span class="text-medium-emphasis ml-1">{{ linkedCount }}</span></v-tab>
        <v-tab value="add">Add outputs</v-tab>
      </v-tabs>

      <!-- Linked outputs -->
      <div v-if="tab === 'linked'" class="mt-3">
        <p class="text-body-2 text-medium-emphasis mb-3">
          Everything here counts as funded by {{ award.funder_award_id }} unless you remove it.
        </p>
        <div v-if="loadingWorks" class="pa-6 text-center">
          <v-progress-circular indeterminate size="24" width="2" color="grey" />
        </div>
        <v-card v-else-if="!rows.length && !addedRows.length" variant="outlined" class="rounded-o pa-5">
          Nothing is linked to this grant yet. Use <a href="#" @click.prevent="tab = 'add'">Add outputs</a> to find what it funded.
        </v-card>
        <v-card v-else variant="outlined" class="rounded-o work-list">
          <template v-if="addedRows.length">
            <div class="group-head">Added by you ({{ addedRows.length }})</div>
            <grant-work-row v-for="r in addedRows" :key="'a' + r.work.id" :work="r.work" :chips="['Added by you']">
              <v-btn size="small" variant="text" :loading="cur.isBusy(r.work.id)" @click="cur.undo(r.work.id)">Cancel</v-btn>
            </grant-work-row>
          </template>
          <template v-if="flagged.length">
            <div class="group-head warn">Check these first ({{ flagged.length }})</div>
            <grant-work-row v-for="r in flagged" :key="'f' + r.work.id" :work="r.work" :flags="r.flags" :removed="!!removed(r.work)">
              <row-actions :work="r.work" />
            </grant-work-row>
          </template>
          <template v-if="rest.length">
            <div v-if="flagged.length || addedRows.length" class="group-head">The rest ({{ rest.length }})</div>
            <grant-work-row v-for="r in rest" :key="r.work.id" :work="r.work" :removed="!!removed(r.work)">
              <row-actions :work="r.work" />
            </grant-work-row>
          </template>
        </v-card>
        <div v-if="totalWorks > works.length" class="text-body-2 text-medium-emphasis mt-2">
          Showing {{ works.length }} of {{ totalWorks }} linked outputs.
        </div>
      </div>

      <!-- Add outputs -->
      <div v-else class="mt-3">
        <p class="text-body-2 text-medium-emphasis mb-3">
          Papers, preprints, datasets, software, reports, theses: anything in OpenAlex counts.
        </p>
        <v-btn-toggle v-model="scope" mandatory density="compact" variant="outlined" divided class="mb-3">
          <v-btn value="mine" size="small">My works</v-btn>
          <v-btn value="all" size="small">All of OpenAlex</v-btn>
          <v-btn value="doi" size="small">Paste DOIs</v-btn>
        </v-btn-toggle>
        <template v-if="scope === 'doi'">
          <v-textarea v-model="doiText" variant="outlined" rows="3" density="compact" hide-details
                      placeholder="One DOI per line, e.g. 10.1186/s12889-024-12345-6" />
          <v-btn class="mt-2" variant="flat" color="primary" :loading="searching" @click="lookUpDois">Look up</v-btn>
        </template>
        <v-text-field v-else v-model="query" variant="outlined" density="compact" hide-details clearable
                      prepend-inner-icon="mdi-magnify"
                      :placeholder="scope === 'mine' ? 'Search your works by title' : 'Search all works by title, DOI or keywords'"
                      @keyup.enter="search" @click:clear="results = []" />
        <div v-if="searching" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
        <v-card v-else-if="results.length" variant="outlined" class="rounded-o work-list mt-3">
          <grant-work-row v-for="w in results" :key="'s' + w.id" :work="w">
            <v-chip v-if="isLinked(w)" size="small" variant="outlined" color="success">Linked</v-chip>
            <v-btn v-else-if="cur.pendingFor(w.id)?.action === 'add'" size="small" variant="text"
                   :loading="cur.isBusy(w.id)" @click="cur.undo(w.id)">Cancel</v-btn>
            <v-btn v-else size="small" variant="flat" color="primary" :loading="cur.isBusy(w.id)"
                   @click="cur.add(w)">Add to this grant</v-btn>
          </grant-work-row>
        </v-card>
        <div v-else-if="searched" class="text-body-2 text-medium-emphasis mt-3">No matches.</div>
        <div v-if="missingDois.length" class="text-body-2 text-medium-emphasis mt-2">
          Not found in OpenAlex: {{ missingDois.join(', ') }}
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
// Grant reporting, step 2 (oxjob #2653): one grant's linked outputs, with remove / add / undo as users-api curations
// (property 'awards', oxjob #2652). Read side is the live API: /awards/G and /works?filter=awards.id:G.
import { ref, computed, watch, onMounted, h, defineComponent } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { VBtn } from 'vuetify/components';
import { api } from '@/api';
import { useGrantCurations } from '@/composables/useGrantCurations';
import GrantWorkRow from '@/components/Grants/GrantWorkRow.vue';
import { grantDates, grantAmount, monthYear } from '@/views/Settings/grantFormat';

defineOptions({ name: 'SettingsGrant' });

const route = useRoute();
const store = useStore();
const awardShortId = computed(() => String(route.params.awardId || '').toUpperCase());
const myAuthorId = computed(() => String(store.getters['user/userAuthorId'] || '').match(/A\d+/i)?.[0]?.toUpperCase());
const cur = useGrantCurations(awardShortId);

const award = ref(null);
const loadingAward = ref(true);
const works = ref([]);
const totalWorks = ref(0);
const loadingWorks = ref(true);
const addedWorks = ref({}); // sid -> work, for pending adds not in the linked list
const tab = ref(route.query.tab === 'add' ? 'add' : 'linked');

useHead({ title: computed(() => award.value ? `Grant reporting: ${award.value.funder_award_id}` : 'Grant reporting') });

const WORK_SELECT = 'id,doi,display_name,publication_year,type,primary_location,authorships';
const leadName = computed(() => {
  const li = award.value?.lead_investigator;
  return li ? [li.given_name, li.family_name].filter(Boolean).join(' ') : '';
});

const removed = (w) => cur.pendingFor(w.id)?.action === 'remove';
const linkedIds = computed(() => new Set(works.value.map((w) => cur.shortWorkId(w.id))));
const isLinked = (w) => linkedIds.value.has(cur.shortWorkId(w.id)) && !removed(w);

function flagsFor(w) {
  const f = [];
  const startYear = award.value?.start_year;
  if (startYear && w.publication_year && w.publication_year < startYear) {
    f.push(`Published in ${w.publication_year}, before this grant started (${monthYear(award.value.start_date, startYear)}).`);
  }
  const authorIds = (w.authorships || []).map((a) => String(a.author?.id || '').match(/A\d+/i)?.[0]?.toUpperCase());
  if (myAuthorId.value && !authorIds.includes(myAuthorId.value)) {
    f.push("You're not listed as an author. Keep it if your team produced it under this grant.");
  }
  return f;
}
const rows = computed(() => works.value.map((w) => ({ work: w, flags: flagsFor(w) })));
const flagged = computed(() => rows.value.filter((r) => r.flags.length));
const rest = computed(() => rows.value.filter((r) => !r.flags.length));
const addedRows = computed(() => cur.pendingAdds.value
  .filter((p) => !linkedIds.value.has(p.sid))
  .map((p) => ({ work: p.work || addedWorks.value[p.sid] || { id: p.sid, display_name: p.sid } })));
const linkedCount = computed(() => works.value.length + addedRows.value.length - cur.pendingRemoveCount.value);

// Row buttons: "Not from this grant", or Cancel on a pending removal.
const RowActions = defineComponent({
  props: { work: Object },
  setup(props) {
    return () => removed(props.work)
      ? h(VBtn, { size: 'small', variant: 'text', loading: cur.isBusy(props.work.id), onClick: () => cur.undo(props.work.id) }, () => 'Cancel')
      : h(VBtn, { size: 'small', variant: 'outlined', color: 'error', loading: cur.isBusy(props.work.id), onClick: () => cur.remove(props.work) }, () => 'Not from this grant');
  },
});

async function loadAward() {
  loadingAward.value = true;
  try {
    // The list endpoint with an id filter, as the grant list reads awards (getEntity on /awards/G… came back empty).
    const resp = await api.getResultsList(api.makeUrl('awards', { filter: `id:${awardShortId.value}`, 'per-page': 1 }));
    award.value = resp?.results?.[0] || null;
  } catch (e) {
    console.warn('grant reporting: award load failed', e);
    award.value = null;
  } finally {
    loadingAward.value = false;
  }
}

async function loadWorks() {
  loadingWorks.value = true;
  try {
    const all = [];
    for (let page = 1; page <= 3; page++) {
      const resp = await api.getResultsList(api.makeUrl('works', {
        filter: `awards.id:${awardShortId.value}`, sort: 'publication_year:desc', 'per-page': 100, page, select: WORK_SELECT,
      }));
      all.push(...(resp?.results || []));
      totalWorks.value = resp?.meta?.count || 0;
      if (all.length >= totalWorks.value) break;
    }
    works.value = all;
  } finally {
    loadingWorks.value = false;
  }
}

async function loadAddedWorks() {
  const ids = cur.pendingAdds.value.map((p) => p.sid).filter((sid) => !addedWorks.value[sid]);
  if (!ids.length) return;
  const resp = await api.getResultsList(api.makeUrl('works', {
    filter: `ids.openalex:${ids.join('|')}`, 'per-page': 50, select: WORK_SELECT,
  }));
  const next = { ...addedWorks.value };
  (resp?.results || []).forEach((w) => { next[cur.shortWorkId(w.id)] = w; });
  addedWorks.value = next;
}

// Add outputs: search my works, all works, or look up DOIs.
const scope = ref('mine');
const query = ref('');
const doiText = ref('');
const results = ref([]);
const searching = ref(false);
const searched = ref(false);
const missingDois = ref([]);

async function search() {
  const q = (query.value || '').trim();
  if (scope.value === 'all' && !q) return;
  searching.value = true;
  missingDois.value = [];
  try {
    const params = { 'per-page': 25, select: WORK_SELECT };
    if (q) params.search = q;
    if (scope.value === 'mine') {
      params.filter = `authorships.author.id:${myAuthorId.value}`;
      if (!q) params.sort = 'publication_year:desc';
    }
    const resp = await api.getResultsList(api.makeUrl('works', params));
    results.value = resp?.results || [];
  } finally {
    searching.value = false;
    searched.value = true;
  }
}

async function lookUpDois() {
  const dois = doiText.value.split(/[\s,]+/)
    .map((s) => s.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:/i, ''))
    .filter((s) => /^10\./.test(s)).slice(0, 25);
  if (!dois.length) return;
  searching.value = true;
  try {
    const resp = await api.getResultsList(api.makeUrl('works', {
      filter: `doi:${dois.join('|')}`, 'per-page': 50, select: WORK_SELECT,
    }));
    results.value = resp?.results || [];
    const found = new Set(results.value.map((w) => String(w.doi || '').toLowerCase().replace('https://doi.org/', '')));
    missingDois.value = dois.filter((d) => !found.has(d.toLowerCase()));
  } finally {
    searching.value = false;
    searched.value = true;
  }
}

watch(scope, () => { results.value = []; searched.value = false; missingDois.value = []; if (scope.value === 'mine') search(); });
watch(tab, (t) => { if (t === 'add' && scope.value === 'mine' && !results.value.length) search(); });

async function loadAll() {
  await Promise.all([loadAward(), loadWorks(), cur.reconcile()]);
  loadAddedWorks();
}
onMounted(() => { loadAll(); if (tab.value === 'add') search(); });
watch(awardShortId, loadAll);
watch(() => cur.pendingAdds.value.length, loadAddedWorks);
</script>

<style scoped>
.back-link { display: inline-flex; align-items: center; gap: 2px; text-decoration: none; }
.grant-head { background: #fff; }
.grant-h1 { line-height: 1.3; margin: 2px 0 10px; }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin: 0; }
.facts dt { color: #5c5c5c; }
.facts dd { margin: 0; }
.work-list { background: #fff; overflow: hidden; }
.group-head { padding: 8px 16px; background: #fafafa; border-top: 1px solid #f0f0f0; font-size: 12px; font-weight: 600;
  letter-spacing: .4px; text-transform: uppercase; color: #5c5c5c; }
.group-head:first-child { border-top: none; }
.group-head.warn { background: #fff4d6; color: #9a6700; }
</style>
