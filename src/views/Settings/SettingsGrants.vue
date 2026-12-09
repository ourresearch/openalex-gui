<template>
  <div>
    <h1 class="text-h5 font-weight-bold mb-2">Grant reporting</h1>
    <p class="text-body-2 text-grey-darken-1 mb-6">
      Check what your grants produced. We've linked the outputs we could find; remove anything that's wrong and add
      what's missing. Changes are applied in 1-2 days, and your funders see them in OpenAlex.
    </p>
    <p v-if="authorId" class="text-body-2 mb-6 mt-n3">
      <router-link to="/settings/grants/funders">Check the funders on your works</router-link>, including funding with no grant number.
    </p>
    <v-card v-if="authorId" variant="outlined" class="rounded-o pa-4 mb-6 checks-card" to="/settings/grants/check">
      <div class="d-flex align-center ga-2">
        <v-icon color="primary">mdi-lightbulb-on-outline</v-icon>
        <div class="flex-grow-1">
          <div class="font-weight-bold">Check my funding links <v-chip size="x-small" variant="outlined" color="warning" class="ml-1">Alpha</v-chip></div>
          <div class="text-body-2 text-medium-emphasis">
            Links on your works that look wrong, and funders or grants that look missing, each with the reason.
          </div>
        </div>
        <v-icon>mdi-chevron-right</v-icon>
      </div>
    </v-card>

    <v-card v-if="!authorId" variant="outlined" class="rounded-o pa-5">
      <div class="font-weight-bold mb-1">Claim your author profile first</div>
      <div class="text-body-2 text-medium-emphasis mb-3">
        Grant reporting works from your OpenAlex author profile: it lists the grants that name you as an investigator.
      </div>
      <v-btn variant="flat" color="primary" to="/settings/profile">Go to your profile settings</v-btn>
    </v-card>

    <div v-else-if="loading" class="pa-6 text-center">
      <v-progress-circular indeterminate size="24" width="2" color="grey" />
    </div>

    <template v-else>
      <v-card v-if="!grants.length && !addedGrants.length && !reported.length" variant="outlined" class="rounded-o pa-5 mb-6">
        <div class="font-weight-bold mb-1">No grants yet</div>
        <div class="text-body-2 text-medium-emphasis">
          We haven't found a grant that names you as an investigator. Find yours below, or add one we don't hold.
        </div>
      </v-card>

      <v-card
        v-for="g in grants"
        :key="g.id"
        variant="outlined"
        class="rounded-o pa-4 mb-3 grant-card"
        :class="{ 'grant-card--removed': removedMe(g) }"
        :to="removedMe(g) ? undefined : `/settings/grants/${shortAwardId(g.id)}`"
      >
        <div class="text-caption text-medium-emphasis">
          {{ g.funder?.display_name }}<span v-if="g.funder_scheme"> · {{ g.funder_scheme }}</span>
        </div>
        <div class="text-subtitle-1 font-weight-bold grant-title">{{ g.display_name || g.funder_award_id }}</div>
        <div class="text-body-2 text-medium-emphasis">
          {{ g.funder_award_id }}<span v-if="grantDates(g)"> · {{ grantDates(g) }}</span><span v-if="grantAmount(g)"> · {{ grantAmount(g) }}</span>
        </div>
        <div class="mt-3 d-flex flex-wrap ga-2 align-center">
          <v-chip size="small" variant="outlined" :color="g.funded_outputs_count ? 'success' : 'warning'">
            {{ g.funded_outputs_count || 0 }} {{ g.funded_outputs_count === 1 ? 'output' : 'outputs' }} linked
          </v-chip>
          <v-chip v-if="reviewedOn(g)" size="small" variant="outlined" color="success" prepend-icon="mdi-check">
            Reviewed {{ reviewedOn(g) }}
          </v-chip>
          <v-chip v-else size="small" variant="outlined">Not reviewed yet</v-chip>
          <template v-if="removedMe(g)">
            <v-chip size="small" variant="outlined" color="error">You removed yourself · live in 1–2 days</v-chip>
            <v-btn size="small" variant="text" :loading="busy === g.id" @click.prevent.stop="undoMine(g.id, 'remove')">Undo</v-btn>
          </template>
        </div>
      </v-card>

      <template v-if="addedGrants.length">
        <div class="section-head">Added by you</div>
        <v-card v-for="g in addedGrants" :key="'add' + g.id" variant="outlined" class="rounded-o pa-4 mb-3 grant-card">
          <div class="text-caption text-medium-emphasis">{{ g.funder?.display_name }}</div>
          <div class="text-subtitle-1 font-weight-bold grant-title">{{ g.display_name || g.funder_award_id }}</div>
          <div class="text-body-2 text-medium-emphasis">{{ g.funder_award_id }}<span v-if="grantDates(g)"> · {{ grantDates(g) }}</span></div>
          <div class="mt-3 d-flex flex-wrap ga-2 align-center">
            <v-chip size="small" variant="outlined" color="success">Added to your profile · live in 1–2 days</v-chip>
            <v-btn size="small" variant="text" :loading="busy === g.id" @click="undoMine(g.id, 'add')">Cancel</v-btn>
          </div>
        </v-card>
      </template>

      <template v-if="reported.length">
        <div class="section-head">Grants you added that OpenAlex doesn't hold</div>
        <v-card v-for="r in reported" :key="r.key" variant="outlined" class="rounded-o pa-4 mb-3 grant-card">
          <div class="text-caption text-medium-emphasis">{{ funderNames[r.funderShort] || r.funderShort }}</div>
          <div class="text-subtitle-1 font-weight-bold grant-title">{{ r.title || r.number }}</div>
          <div class="text-body-2 text-medium-emphasis">{{ r.number }}</div>
          <div class="mt-3 d-flex flex-wrap ga-2 align-center">
            <v-chip size="small" variant="outlined" :color="r.state.color" :prepend-icon="r.state.icon">{{ r.state.label }}</v-chip>
            <v-btn size="small" variant="text" :loading="busy === r.key" @click="cancelReported(r)">Remove</v-btn>
          </div>
          <div v-if="r.state.reason" class="text-body-2 text-medium-emphasis mt-2">{{ r.state.reason }}</div>
          <check-rules v-if="r.state.waiting" class="mt-3" :funder-name="funderNames[r.funderShort]" />
        </v-card>
      </template>

      <v-card variant="outlined" class="rounded-o pa-5 mt-6 missing-card">
        <div class="font-weight-bold mb-1">Missing a grant?</div>
        <div class="text-body-2 text-medium-emphasis mb-3">
          Search by grant number or title. When you find yours, add it to your profile.
        </div>
        <award-search ref="searchRef">
          <template #default="{ award }">
            <v-chip v-if="isMine(award)" size="small" variant="outlined" color="success">On your profile</v-chip>
            <v-chip v-else-if="pendingAdd(award)" size="small" variant="outlined" color="success">Added</v-chip>
            <v-btn v-else size="small" variant="flat" color="primary" :loading="busy === award.id" @click="addMine(award)">
              This is my grant
            </v-btn>
          </template>
          <template #none>
            <a href="#" @click.prevent="openReported">Add it as a grant OpenAlex doesn't hold</a>.
          </template>
        </award-search>
        <div class="text-body-2 mt-3">
          Not in OpenAlex at all?
          <a href="#" @click.prevent="openReported">Add a grant OpenAlex doesn't hold</a>.
        </div>
      </v-card>
    </template>

    <reported-award-dialog v-model="reportedOpen" :initial-number="initialNumber" @added="loadRows" />
  </div>
</template>

<script setup>
// Grant reporting, step 1 (oxjob #2653, extended in #3033): the signed-in researcher's grants, from the awards that
// name their claimed author profile as an investigator (#1847), plus:
// - "This is my grant": {entity:'authors', entity_id:A, property:'awards', action:'add', value:G}; remove = "remove me";
// - grants OpenAlex doesn't hold: property 'reported_awards', value = JSON {funder, number, title}, public once checked;
// - review dates from property 'award_reviews'.
// Pending state comes from the person's own rows (curationState.openChangesBySlot).
import { ref, computed, watch, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { api } from '@/api';
import { shortAwardId, grantDates, grantAmount } from '@/views/Settings/grantFormat';
import { fullId, shortAuthorId, shortFunderId } from '@/grantCuration/ids';
import { myCurations, postCuration, errorMessage } from '@/grantCuration/usersApi';
import { openChangesBySlot, latestBySlot, parseReportedAward, slotKey } from '@/grantCuration/curationState';
import AwardSearch from '@/components/Grants/AwardSearch.vue';
import ReportedAwardDialog from '@/components/Grants/ReportedAwardDialog.vue';
import CheckRules from '@/components/Grants/CheckRules.vue';

defineOptions({ name: 'SettingsGrants' });
useHead({ title: 'Grant reporting' });

const store = useStore();
const authorId = computed(() => store.getters['user/userAuthorId']);
const authorFull = computed(() => fullId(shortAuthorId(authorId.value)));
const grants = ref([]);
const count = ref(0);
const loading = ref(true);
const rows = ref([]);
const extraAwards = ref({}); // G -> award, for adds not yet in the list
const funderNames = ref({});
const busy = ref(null);
const reportedOpen = ref(false);
const searchRef = ref(null);
const initialNumber = ref('');

const SELECT = 'id,display_name,funder,funder_award_id,funder_scheme,start_date,end_date,start_year,end_year,amount,currency,funded_outputs_count';

const awardChanges = computed(() => openChangesBySlot(rows.value, { entity: 'authors', property: 'awards' }));
const changeFor = (gid) => awardChanges.value[`authors|${authorFull.value}|awards|${fullId(shortAwardId(gid))}`] || null;
const removedMe = (g) => changeFor(g.id)?.action === 'remove';
const pendingAdd = (a) => changeFor(a.id)?.action === 'add';
const myGrantIds = computed(() => new Set(grants.value.map((g) => shortAwardId(g.id))));
const isMine = (a) => myGrantIds.value.has(shortAwardId(a.id)) && !removedMe(a);

const addedGrants = computed(() => Object.values(awardChanges.value)
  .filter((c) => c.action === 'add' && !myGrantIds.value.has(shortAwardId(c.value)))
  .map((c) => extraAwards.value[shortAwardId(c.value)] || { id: c.value, funder_award_id: shortAwardId(c.value) }));

const reviews = computed(() => latestBySlot(rows.value, { entity: 'authors', property: 'award_reviews' }));
function reviewedOn(g) {
  const r = reviews.value[`authors|${authorFull.value}|award_reviews|${fullId(shortAwardId(g.id))}`];
  if (!r?.created) return '';
  return new Date(r.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// walden's receipt says what happened to a reported grant (CONTRACT.md §6): served, held_unchecked or rejected.
function reportedState(r) {
  const outcome = r.walden?.outcome;
  if (outcome === 'served' || outcome === 'applied') {
    return { label: 'Public', color: 'success', icon: 'mdi-check', waiting: false };
  }
  if (outcome === 'rejected') {
    return { label: 'Not added', color: 'error', icon: 'mdi-close', waiting: false, reason: r.walden?.reason || '' };
  }
  return { label: 'Waiting for a check', color: 'warning', icon: 'mdi-clock-outline', waiting: true };
}

// Grants I added that OpenAlex doesn't hold: the latest row per value, while it's an add.
const reported = computed(() => Object.values(latestBySlot(rows.value, { entity: 'authors', property: 'reported_awards' }))
  .filter((r) => r.action === 'add')
  .map((r) => {
    const v = parseReportedAward(r.value) || {};
    return { key: slotKey(r), row: r, funderShort: shortFunderId(v.funder), number: v.number, title: v.title, state: reportedState(r) };
  }));

async function loadGrants() {
  const short = shortAuthorId(authorId.value);
  const resp = await api.getResultsList(api.makeUrl('awards', {
    filter: `investigators.author.id:${short}`, sort: 'start_year:desc', 'per-page': 50, select: SELECT,
  }));
  grants.value = resp?.results || [];
  count.value = resp?.meta?.count || 0;
}

async function loadExtraAwards() {
  const ids = Object.values(awardChanges.value).filter((c) => c.action === 'add').map((c) => shortAwardId(c.value))
    .filter((id) => id && !extraAwards.value[id] && !myGrantIds.value.has(id));
  if (!ids.length) return;
  const resp = await api.getResultsList(api.makeUrl('awards', { filter: `id:${ids.slice(0, 50).join('|')}`, 'per-page': 50, select: SELECT }))
    .catch(() => null);
  const next = { ...extraAwards.value };
  (resp?.results || []).forEach((a) => { next[shortAwardId(a.id)] = a; });
  extraAwards.value = next;
}

async function loadFunderNames() {
  const ids = [...new Set(reported.value.map((r) => r.funderShort).filter((f) => f && !funderNames.value[f]))];
  if (!ids.length) return;
  const resp = await api.get('funders', { filter: `openalex:${ids.join('|')}`, 'per-page': 50, select: 'id,display_name' }).catch(() => null);
  const next = { ...funderNames.value };
  (resp?.results || []).forEach((f) => { next[shortFunderId(f.id)] = f.display_name; });
  funderNames.value = next;
}

async function loadRows() {
  try {
    rows.value = await myCurations('authors');
  } catch (e) {
    console.warn('grant reporting: curations load failed', e);
    rows.value = [];
  }
  await Promise.all([loadExtraAwards(), loadFunderNames()]);
}

async function load() {
  if (!authorId.value) { loading.value = false; return; }
  loading.value = true;
  try {
    await loadGrants();
    await loadRows();
  } finally {
    loading.value = false;
  }
}

function post(action, gid) {
  return postCuration({ entity: 'authors', entity_id: authorFull.value, property: 'awards', action, value: fullId(shortAwardId(gid)) });
}

async function addMine(award) {
  busy.value = award.id;
  try {
    const row = await post('add', award.id);
    if (row?.skipped) {
      store.commit('snackbar', 'That grant is already on your profile.');
    } else {
      extraAwards.value = { ...extraAwards.value, [shortAwardId(award.id)]: award };
      store.commit('snackbar', 'Added to your profile. Live in 1–2 days.');
    }
    await loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    busy.value = null;
  }
}

// Undo is a newer row with the opposite action (#2652's rule; users-api refuses DELETE on these rows).
async function undoMine(gid, action) {
  busy.value = gid;
  try {
    await post(action === 'add' ? 'remove' : 'add', gid);
    store.commit('snackbar', action === 'add' ? "Undone: it won't be added." : 'Undone: you stay on this grant.');
    await loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    busy.value = null;
  }
}

async function cancelReported(r) {
  busy.value = r.key;
  try {
    await postCuration({ entity: 'authors', entity_id: authorFull.value, property: 'reported_awards', action: 'remove', value: r.row.value });
    store.commit('snackbar', 'Removed.');
    await loadRows();
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    busy.value = null;
  }
}

function openReported() {
  initialNumber.value = searchRef.value?.query || '';
  reportedOpen.value = true;
}

onMounted(load);
watch(authorId, load);
</script>

<style scoped>
.grant-card { background: #fff; }
.grant-card--removed .grant-title { text-decoration: line-through; color: #8a8a8a; }
.grant-title { line-height: 1.35; margin: 2px 0 4px; }
.section-head { margin: 24px 0 10px; font-size: 12px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; color: #5c5c5c; }
.missing-card { background: #fff; }
</style>
