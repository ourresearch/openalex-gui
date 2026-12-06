<template>
  <div>
    <router-link to="/settings/grants" class="text-body-2 text-medium-emphasis back-link">
      <v-icon size="14">mdi-chevron-left</v-icon> Grant reporting
    </router-link>
    <h1 class="text-h5 font-weight-bold mt-3 mb-2">Funders on my works</h1>
    <p class="text-body-2 text-grey-darken-1 mb-4">
      Check who funded each of your works. Remove a funder that's wrong and add one that's missing, even without a grant
      number. Changes are applied in 1-2 days.
    </p>

    <v-card v-if="!authorId" variant="outlined" class="rounded-o pa-5">
      <div class="font-weight-bold mb-1">Claim your author profile first</div>
      <div class="text-body-2 text-medium-emphasis mb-3">This page lists the works on your OpenAlex author profile.</div>
      <v-btn variant="flat" color="primary" to="/settings/profile">Go to your profile settings</v-btn>
    </v-card>

    <template v-else>
      <div class="d-flex flex-wrap ga-2 align-center mb-3">
        <v-text-field v-model="query" variant="outlined" density="compact" hide-details clearable
                      prepend-inner-icon="mdi-magnify" placeholder="Search your works by title" class="search"
                      @keyup.enter="reload" @click:clear="query = ''; reload()" />
        <v-btn-toggle v-model="show" mandatory density="compact" variant="outlined" divided @update:model-value="reload">
          <v-btn value="all" size="small">All</v-btn>
          <v-btn value="none" size="small">No funder yet</v-btn>
        </v-btn-toggle>
      </div>

      <div v-if="loading && !works.length" class="pa-6 text-center">
        <v-progress-circular indeterminate size="24" width="2" color="grey" />
      </div>
      <v-card v-else-if="!works.length" variant="outlined" class="rounded-o pa-5">No works match.</v-card>

      <v-card v-else variant="outlined" class="rounded-o work-list">
        <div v-for="w in works" :key="w.id" class="work-row">
          <div class="text-body-2 font-weight-bold work-title">
            <router-link :to="`/works/${shortWorkId(w.id)}`">{{ w.display_name || 'Untitled' }}</router-link>
          </div>
          <div class="text-caption text-medium-emphasis">
            {{ workType(w.type) }}<span v-if="w.publication_year"> · {{ w.publication_year }}</span><span v-if="workSource(w)"> · {{ workSource(w) }}</span>
          </div>

          <div class="mt-2 d-flex flex-wrap ga-2 align-center">
            <span v-if="!fundersFor(w).length" class="text-caption text-medium-emphasis">No funder listed.</span>
            <v-chip v-for="f in fundersFor(w)" :key="f.id" size="small" variant="outlined"
                    :class="{ removed: f.state === 'removed' }" :color="f.state === 'added' ? 'success' : undefined">
              <span>{{ f.display_name }}</span>
              <span v-if="f.grants" class="text-medium-emphasis ml-1">· {{ f.grants }} {{ f.grants === 1 ? 'grant' : 'grants' }}</span>
              <span v-if="f.state === 'added'" class="ml-1">· added by you</span>
              <template #append>
                <v-progress-circular v-if="isBusy(w, f)" indeterminate size="12" width="1" class="ml-1" />
                <v-btn v-else-if="f.state" size="x-small" variant="text" class="ml-1 px-1" @click="cancel(w, f)">Cancel</v-btn>
                <v-btn v-else icon="mdi-close" size="x-small" variant="text" density="compact" class="ml-1"
                       :aria-label="`${f.display_name} didn't fund this work`" @click="askRemove(w, f)" />
              </template>
            </v-chip>
            <v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="openAdd(w)">Add a funder</v-btn>
          </div>

          <div v-if="adding === w.id" class="mt-2 add-box">
            <v-autocomplete v-model="picked" v-model:search="funderQuery" :items="funderOptions" item-title="display_name"
                            item-value="id" return-object :loading="funderLoading" no-filter autofocus hide-details
                            variant="outlined" density="compact" placeholder="Search funders, e.g. National Science Foundation"
                            :no-data-text="funderQuery?.length >= 2 ? 'No funder found' : 'Type a funder name'"
                            @update:model-value="addPicked(w)">
              <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps" :subtitle="item.raw.hint" />
              </template>
            </v-autocomplete>
            <div class="text-caption text-medium-emphasis mt-1">
              Funders come from ROR. If yours isn't here, <router-link to="/support">tell us</router-link>.
              <a href="#" class="ml-2" @click.prevent="adding = null">Close</a>
            </div>
          </div>
        </div>
      </v-card>

      <div v-if="works.length < count" class="mt-3 text-center">
        <v-btn variant="outlined" size="small" :loading="loading" @click="loadMore">Show more</v-btn>
        <div class="text-caption text-medium-emphasis mt-1">Showing {{ works.length }} of {{ count }}</div>
      </div>
    </template>

    <v-dialog v-model="confirm.open" max-width="440">
      <v-card class="pa-2">
        <v-card-title class="text-subtitle-1 font-weight-bold">Remove {{ confirm.funder?.display_name }}?</v-card-title>
        <v-card-text class="text-body-2">
          {{ confirm.funder?.display_name }} will no longer show as a funder of this work.
          <template v-if="confirm.funder?.grants">
            Its {{ confirm.funder.grants === 1 ? 'grant' : `${confirm.funder.grants} grants` }} on this work go too.
          </template>
          Applied in 1-2 days.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirm.open = false">Keep it</v-btn>
          <v-btn variant="flat" color="primary" @click="doRemove">Remove</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
// Grant reporting, funders (oxjob #2653): the signed-in researcher's works with the funders OpenAlex links to each;
// they remove a wrong funder or add a missing one. Each click is one users-api curation
// {entity:'works', property:'funders', action, value:F} (oxjob #2652). Removing a funder also takes its grants off the
// work (#2652's funder rule a, Rohan's decision of 2 Dec).
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { api } from '@/api';
import { useFundingCurations } from '@/composables/useFundingCurations';
import { FUNDERS_PROPERTY, shortWorkId, shortValueId } from '@/composables/fundingCurations';
import { workSource, workType } from '@/views/Settings/grantFormat';

defineOptions({ name: 'SettingsWorkFunders' });
useHead({ title: 'Funders on my works' });

const store = useStore();
const authorId = computed(() => String(store.getters['user/userAuthorId'] || '').match(/A\d+/i)?.[0]?.toUpperCase());
const cur = useFundingCurations(FUNDERS_PROPERTY, () => store.dispatch('user/fetchMyWorkCurations'));

const works = ref([]);
const count = ref(0);
const page = ref(1);
const loading = ref(false);
const query = ref('');
const show = ref('all');
const addedFunders = ref({}); // F short id -> {id, display_name}, for adds made on this page

const SELECT = 'id,display_name,type,publication_year,primary_location,funders,awards';

async function fetchPage(p) {
  const filters = [`author.id:${authorId.value}`];
  if (show.value === 'none') filters.push('funders.id:null');
  const params = { filter: filters.join(','), sort: 'publication_date:desc', 'per-page': 25, page: p, select: SELECT };
  if (query.value?.trim()) params.search = query.value.trim();
  return api.getResultsList(api.makeUrl('works', params));
}

async function reload() {
  if (!authorId.value) return;
  loading.value = true;
  try {
    page.value = 1;
    const resp = await fetchPage(1);
    works.value = resp?.results || [];
    count.value = resp?.meta?.count || 0;
  } finally {
    loading.value = false;
  }
}

async function loadMore() {
  loading.value = true;
  try {
    const resp = await fetchPage(page.value + 1);
    page.value += 1;
    works.value = [...works.value, ...(resp?.results || [])];
  } finally {
    loading.value = false;
  }
}

// The funders shown on a work: what the API serves, minus nothing (a removal shows struck through until applied),
// plus the person's adds on their way. state: '' | 'removed' | 'added'.
function fundersFor(w) {
  const served = (w.funders || []).map((f) => {
    const c = cur.changeFor(w.id, f.id);
    const grants = (w.awards || []).filter((a) => shortValueId(a.funder_id) === shortValueId(f.id)).length;
    return { id: f.id, display_name: f.display_name, grants, state: c?.action === 'remove' ? 'removed' : '' };
  });
  const servedIds = new Set(served.map((f) => shortValueId(f.id)));
  const adds = cur.changes.value
    .filter((c) => c.action === 'add' && c.work === shortWorkId(w.id) && !servedIds.has(c.value))
    .map((c) => ({
      id: c.value,
      display_name: c.extra?.display_name || addedFunders.value[c.value]?.display_name || c.value,
      grants: 0,
      state: 'added',
    }));
  return [...served, ...adds];
}

const isBusy = (w, f) => cur.isBusy(w.id, f.id);
// An undo asserts the opposite (#2652): canceling an add keeps that funder off the work from then on.
const cancel = (w, f) => cur.undo(w.id, f.id, {
  done: { remove: `Undone: ${f.display_name} stays a funder.`, add: `Undone: ${f.display_name} won't be listed.` },
});

const confirm = reactive({ open: false, work: null, funder: null });
function askRemove(w, f) {
  Object.assign(confirm, { open: true, work: w, funder: f });
}
async function doRemove() {
  const { work, funder } = confirm;
  confirm.open = false;
  await cur.change(work.id, funder.id, 'remove', { done: `Removed ${funder.display_name}. Applied in 1-2 days.` });
}

// Add a funder: autocomplete over OpenAlex funders.
const adding = ref(null);
const picked = ref(null);
const funderQuery = ref('');
const funderOptions = ref([]);
const funderLoading = ref(false);
let funderTimer = null;

function openAdd(w) {
  adding.value = w.id;
  picked.value = null;
  funderQuery.value = '';
  funderOptions.value = [];
}

watch(funderQuery, (q) => {
  clearTimeout(funderTimer);
  if (!q || q.length < 2) { funderOptions.value = []; return; }
  funderTimer = setTimeout(async () => {
    funderLoading.value = true;
    try {
      const rows = await api.getAutocomplete('funders', { q });
      if (funderQuery.value === q) funderOptions.value = (rows || []).filter((r) => /F\d+/i.test(r.id || ''));
    } catch (e) {
      funderOptions.value = [];
    } finally {
      funderLoading.value = false;
    }
  }, 200);
});

async function addPicked(w) {
  const f = picked.value;
  if (!f) return;
  const fid = shortValueId(f.id);
  if ((w.funders || []).some((x) => shortValueId(x.id) === fid)) {
    store.commit('snackbar', `${f.display_name} is already listed.`);
    return;
  }
  addedFunders.value = { ...addedFunders.value, [fid]: { id: f.id, display_name: f.display_name } };
  const ok = await cur.change(w.id, fid, 'add', {
    done: `Added ${f.display_name}. Applied in 1-2 days.`,
    extra: { display_name: f.display_name },
  });
  if (ok) adding.value = null;
}

// Names for adds made in earlier visits: the API knows them by id.
async function nameUnknownFunders() {
  const ids = [...new Set(cur.changes.value.filter((c) => c.action === 'add' && !c.extra && !addedFunders.value[c.value])
    .map((c) => c.value))].slice(0, 50);
  if (!ids.length) return;
  const resp = await api.getResultsList(api.makeUrl('funders', {
    filter: `openalex:${ids.join('|')}`, 'per-page': 50, select: 'id,display_name',
  }));
  const next = { ...addedFunders.value };
  (resp?.results || []).forEach((f) => { next[shortValueId(f.id)] = f; });
  addedFunders.value = next;
}

onMounted(async () => {
  await Promise.all([reload(), cur.reconcile()]);
  nameUnknownFunders();
});
watch(authorId, reload);
</script>

<style scoped>
.back-link { text-decoration: none; }
.search { max-width: 360px; min-width: 220px; }
.work-list { background: #fff; }
.work-row { padding: 12px 16px; border-bottom: 1px solid rgba(0, 0, 0, 0.08); }
.work-row:last-child { border-bottom: none; }
.work-title a { color: inherit; text-decoration: none; }
.work-title a:hover { text-decoration: underline; }
.removed { text-decoration: line-through; opacity: 0.6; }
.add-box { max-width: 460px; }
</style>
