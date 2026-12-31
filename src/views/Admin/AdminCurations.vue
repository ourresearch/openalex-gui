<template>
  <div>
    <!-- Page title -->
    <h1 class="text-h5 font-weight-bold mb-4">Curations</h1>

    <!-- Controls row -->
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <!-- Search field -->
      <v-text-field
        v-model="localSearchQuery"
        variant="outlined"
        density="compact"
        placeholder="Search"
        hide-details
        class="search-field"
        @update:model-value="debouncedSearch"
        @keydown.escape="clearSearch"
      >
        <template #prepend-inner>
          <v-icon size="small" color="grey">mdi-magnify</v-icon>
        </template>
        <template v-if="localSearchQuery" #append-inner>
          <v-btn
            icon
            variant="text"
            size="x-small"
            @click="clearSearch"
          >
            <v-icon size="small">mdi-close</v-icon>
          </v-btn>
        </template>
      </v-text-field>

      <!-- Entity-type filter -->
      <v-select
        v-model="entityFilter"
        :items="entityOptions"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        label="Entity type"
        class="filter-select"
      >
        <template #item="{ item, props: itemProps }">
          <v-list-item v-bind="itemProps" :prepend-icon="item.raw.icon" />
        </template>
        <template #selection="{ item }">
          <v-icon :icon="item.raw.icon" size="small" class="mr-1" />
          {{ item.title }}
        </template>
      </v-select>

      <!-- Action filter -->
      <v-select
        v-model="actionFilter"
        :items="actionOptions"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        label="Action"
        class="filter-select"
      >
        <template #item="{ item, props }">
          <v-list-item v-bind="props" :prepend-icon="item.raw.icon" />
        </template>
        <template #selection="{ item }">
          <v-icon :icon="item.raw.icon" size="small" class="mr-1" />
          {{ item.title }}
        </template>
      </v-select>

      <!-- Status filter -->
      <v-select
        v-model="statusFilter"
        :items="statusOptions"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        label="Status"
        class="filter-select filter-select--status"
      >
        <template #item="{ item, props: itemProps }">
          <v-list-item v-bind="itemProps" :prepend-icon="item.raw.icon" />
        </template>
        <template #selection="{ item }">
          <v-icon :icon="item.raw.icon" size="small" class="mr-1" />
          {{ item.title }}
        </template>
      </v-select>

      <!-- Staff watch list (oxjob #3033): grant-curation rows to look at after the fact (cross-funder claims,
           colliding name variants, researcher-reported grants, merges, large uploads, flip-flops). Never a gate. -->
      <v-btn
        v-if="showWatchFilter"
        :variant="watchOnly ? 'flat' : 'outlined'"
        :color="watchOnly ? 'primary' : undefined"
        prepend-icon="mdi-eye-outline"
        class="text-none watch-btn"
        height="40"
        @click="watchOnly = !watchOnly"
      >
        Watch list
      </v-btn>

      <!-- Submitted-by filter (oxjob #435): "Me", the org's members when the
           viewer can list them, and anyone already shown in the table. -->
      <v-select
        v-model="submitterFilter"
        :items="submitterOptions"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        label="Submitted by"
        class="filter-select filter-select--submitter"
      >
        <template #item="{ item, props: itemProps }">
          <v-list-item v-bind="itemProps" :prepend-icon="item.raw.icon" />
        </template>
        <template #selection="{ item }">
          <v-icon :icon="item.raw.icon" size="small" class="mr-1" />
          {{ item.title }}
        </template>
      </v-select>

    </div>

    <!-- Error alert -->
    <v-alert v-if="error" type="error" density="compact" class="mb-4">{{ error }}</v-alert>

    <!-- Results info and table -->
    <div v-if="curations.length || loading">
      <!-- Info row -->
      <div class="mb-2">
        <span class="text-body-2 text-medium-emphasis">
          Showing {{ showingStart }}-{{ showingEnd }} of {{ totalCountText }} curations
        </span>
      </div>

      <!-- Curations table -->
      <v-table density="comfortable" class="curation-table">
        <thead>
          <tr>
            <th class="col-status" />
            <th>Target entity</th>
            <th>Property</th>
            <th>Value</th>
            <th>Owner</th>
            <th class="col-created">Created</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="curation in curations" :key="curation.id">
            <!-- Status: applied/pending icon -->
            <td class="col-status">
              <v-tooltip location="bottom" :text="statusMeta(curation).label">
                <template #activator="{ props: tipProps }">
                  <v-icon
                    v-bind="tipProps"
                    :icon="statusMeta(curation).icon"
                    :color="statusMeta(curation).color"
                    size="small"
                  />
                </template>
              </v-tooltip>
            </td>

            <!-- Entity: type icon + resolved name -->
            <td>
              <CurationEntityRef
                :entity-ref="descriptorFor(curation).headerRef"
                :entity-map="entityMap"
                :icon="entityMeta(curation.entity).icon"
                max-width="320px"
              />
            </td>

            <!-- Property: action icon + action verb + human property label, so a
                 remove reads "Remove institution" and not just a trash icon.
                 Tooltip (oxjob #193 R9): two rows — action icon + label on
                 top, the raw techy property string in monospace below. -->
            <td>
              <v-tooltip location="bottom" max-width="320">
                <template #activator="{ props: tipProps }">
                  <span v-bind="tipProps" class="cur-property">
                    <v-icon
                      :icon="actionMeta(curation.action).icon"
                      size="small"
                      class="cur-action-icon"
                    />
                    <span class="cur-property-label">{{ actionMeta(curation.action).label }} {{ propertyLabel(curation) }}</span>
                  </span>
                </template>
                <CurationTooltipBody
                  :icon="actionMeta(curation.action).icon"
                  :primary="curationSentence(curation, entityMap) || actionMeta(curation.action).label"
                  :secondary="curation.property || '—'"
                />
              </v-tooltip>
            </td>

            <!-- Value: entity (icon+name) when resolvable, else text. For a
                 remove this is the value being removed, hence not "New value".
                 The previous value is intentionally NOT shown here (oxjob #193
                 R9 — it added little in the list and often just duplicated the
                 new value); the before→after diff lives on the detail page. -->
            <td>
              <CurationEntityRef
                :entity-ref="descriptorFor(curation).targetRef"
                :entity-map="entityMap"
                :icon="refIcon(descriptorFor(curation).targetRef)"
                max-width="280px"
              />
            </td>

            <!-- Owner: name, tooltip with full name + user id beneath -->
            <td>
              <v-tooltip location="bottom" max-width="420">
                <template #activator="{ props: tipProps }">
                  <router-link
                    v-if="isAdminContext && curation.user_id"
                    v-bind="tipProps"
                    :to="`/admin/users/${curation.user_id}`"
                    class="cur-owner-link cur-trunc-cell"
                  >{{ curation.user_name || curation.user_id }}</router-link>
                  <span
                    v-else
                    v-bind="tipProps"
                    class="text-medium-emphasis cur-trunc-cell"
                  >{{ curation.user_name || curation.user_id || '—' }}</span>
                </template>
                <CurationTooltipBody
                  :primary="curation.user_name || curation.user_id || '—'"
                  :secondary="curation.user_id || ''"
                />
              </v-tooltip>
              <v-tooltip
                v-if="curation.user_id && submitterFilter !== curation.user_id"
                location="bottom"
                text="Show only this person's curations"
              >
                <template #activator="{ props: tipProps }">
                  <v-btn
                    v-bind="tipProps"
                    icon="mdi-filter-variant"
                    variant="text"
                    size="x-small"
                    density="comfortable"
                    class="cur-owner-filter"
                    :aria-label="`Show only curations by ${curation.user_name || curation.user_id}`"
                    @click="filterBySubmitter(curation)"
                  />
                </template>
              </v-tooltip>
            </td>

            <!-- Created: short age, links to the curation detail page -->
            <!-- (oxjob #3033) a watch-list row says why, under its age -->
            <td class="col-created">
              <v-tooltip location="bottom" :text="formatExactDate(curation.created)">
                <template #activator="{ props: tipProps }">
                  <router-link
                    v-bind="tipProps"
                    :to="`${curationBasePath}/${curation.id}`"
                    class="cur-created-link"
                  >{{ formatRelativeShort(curation.created) }}</router-link>
                </template>
              </v-tooltip>
              <div v-if="curation.watch_reason" class="watch-reason">{{ watchReasonLabel(curation.watch_reason) }}</div>
            </td>
          </tr>
        </tbody>
      </v-table>

      <!-- Bottom pagination -->
      <div class="d-flex justify-end align-center mt-4">
        <v-btn
          icon
          variant="text"
          size="small"
          :disabled="page <= 1"
          @click="prevPage"
        >
          <v-icon>mdi-chevron-left</v-icon>
        </v-btn>
        <span class="text-body-2 mx-2">Page {{ page }} of {{ Math.max(page, totalPages).toLocaleString() }}{{ totalCountCapped ? '+' : '' }}</span>
        <v-btn
          icon
          variant="text"
          size="small"
          :disabled="!hasNextPage"
          @click="nextPage"
        >
          <v-icon>mdi-chevron-right</v-icon>
        </v-btn>
      </div>
    </div>

    <!-- No results -->
    <div v-else-if="!loading" class="text-center text-medium-emphasis py-8">
      No curations found.
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import { curationDescriptor, curationSentence, useEntityResolver, actionMeta, entityMeta, refIcon, propertyLabel, formatRelativeShort, formatExactDate, statusMeta, watchReasonLabel } from '@/composables/useCurationDescriptor';
import CurationEntityRef from '@/components/CurationEntityRef.vue';
import CurationTooltipBody from '@/components/CurationTooltipBody.vue';

defineOptions({ name: 'AdminCurations' });

const route = useRoute();
const router = useRouter();

// Context-awareness: detect route context for navigation paths
const curationBasePath = computed(() => {
  if (route.path.startsWith('/admin')) return '/admin/curations';
  if (route.path.startsWith('/settings/site-')) return '/settings/site-curations';
  return '/settings/curations';
});
// Owner links to /admin/users/:userId, which only exists in the site-admin
// area. Org-admin / site-settings contexts have no per-user page.
const isAdminContext = computed(() => route.path.startsWith('/admin'));
// State
const curations = ref([]);
const error = ref('');
const loading = ref(false);
const localSearchQuery = ref('');
const entityFilter = ref(null);
const actionFilter = ref(null);
const statusFilter = ref(null);
const { entityMap, resolve: resolveEntities } = useEntityResolver();

// Submitted by (oxjob #435). The API narrows to one user_id within what the
// viewer may already see; it never widens. Options: "Me", the org's members
// (only owners get the roster from GET /organizations/:id), and every
// submitter seen in a loaded page, so curators and site-wide users can pick
// anyone shown in the table.
const store = useStore();
const myUserId = computed(() => store.getters['user/userId']);
const submitterFilter = ref(null);
const knownSubmitters = ref(new Map()); // user_id -> display name
function rememberSubmitters(rows) {
  let changed = false;
  for (const c of rows) {
    if (c.user_id && !knownSubmitters.value.has(c.user_id)) {
      knownSubmitters.value.set(c.user_id, c.user_name || c.user_id);
      changed = true;
    }
  }
  if (changed) knownSubmitters.value = new Map(knownSubmitters.value);
}
const submitterOptions = computed(() => {
  const opts = [];
  if (myUserId.value) {
    opts.push({ title: 'Me', value: myUserId.value, icon: 'mdi-account-circle' });
  }
  const others = [...knownSubmitters.value.entries()]
    .filter(([id]) => id !== myUserId.value)
    .map(([id, name]) => ({ title: name, value: id, icon: 'mdi-account-outline' }))
    .sort((a, b) => a.title.localeCompare(b.title));
  return opts.concat(others);
});
function filterBySubmitter(curation) {
  rememberSubmitters([curation]);
  submitterFilter.value = curation.user_id;
}
async function loadOrgMembers() {
  // Org settings page only; site-wide pages list too many people for a roster.
  const orgId = store.getters['user/organizationId'];
  if (!orgId || route.path.startsWith('/admin') || route.path.startsWith('/settings/site-')) return;
  try {
    const res = await axios.get(`${urlBase.userApi}/organizations/${orgId}`, axiosConfig({ userAuth: true }));
    const members = res.data?.members || [];
    rememberSubmitters(members.map((m) => ({ user_id: m.id, user_name: m.display_name || m.email })));
  } catch {
    // Curators and members get no roster: the table's submitters still fill the list.
  }
}

// Per-curation descriptor cache (stable for a given row id)
const descriptorCache = new Map();
function descriptorFor(curation) {
  let d = descriptorCache.get(curation.id);
  if (!d) {
    d = curationDescriptor(curation);
    descriptorCache.set(curation.id, d);
  }
  return d;
}

// Pagination
const page = ref(1);
const perPage = ref(25);
const totalCount = ref(0);
const totalPages = ref(1);
// The API stops counting at a cap (10,000 site-wide) and says so in
// meta.total_count_capped; shown bare, "of 10000" read as a quota (oxjob #1823).
const totalCountCapped = ref(false);

// Debounce timer
let debounceTimer = null;

// Options. Canonical curation verbs are add/remove/replace; icons come
// from the shared composable so the filter and the table stay in sync.
const actionOptions = ['add', 'remove', 'replace'].map((value) => {
  const m = actionMeta(value);
  return { title: m.label, value, icon: m.icon };
});

const statusOptions = [
  { title: 'Pending', value: 'pending', icon: 'mdi-clock-outline' },
  { title: 'Applied', value: 'applied', icon: 'mdi-check-circle' },
  { title: 'Superseded', value: 'superseded', icon: 'mdi-swap-horizontal' },
  { title: 'Not seen live yet', value: 'timed_out', icon: 'mdi-clock-alert-outline' },
];

// Funders and grants join the list for accounts in the grant curation beta (oxjob #3033).
const grantCurationEnabled = computed(() => store.getters['user/grantCurationEnabled']);
const entityOptions = computed(() => [...['ras', 'authors', 'works'], ...(grantCurationEnabled.value ? ['funders', 'awards'] : [])]
  .map((value) => {
    const m = entityMeta(value);
    return { title: m.label, value, icon: m.icon };
  }));

// The watch list is staff-only (GET /curations?watch=true), on the site-wide pages, during the beta.
const showWatchFilter = computed(() => grantCurationEnabled.value && store.getters['user/hasSiteWideAccess']
  && curationBasePath.value !== '/settings/curations');
const watchOnly = ref(route.query.watch === 'true');

// Computed
const showingStart = computed(() => {
  if (totalCount.value === 0) return 0;
  return (page.value - 1) * perPage.value + 1;
});

const totalCountText = computed(() => {
  return totalCount.value.toLocaleString() + (totalCountCapped.value ? '+' : '');
});

// Past a capped count, a full page means more rows may follow.
const hasNextPage = computed(() => {
  return page.value < totalPages.value
    || (totalCountCapped.value && curations.value.length === perPage.value);
});

const showingEnd = computed(() => {
  if (totalCountCapped.value) return (page.value - 1) * perPage.value + curations.value.length;
  return Math.min(page.value * perPage.value, totalCount.value);
});

// Methods
async function fetchCurations() {
  error.value = '';
  loading.value = true;

  try {
    const params = new URLSearchParams({
      page: page.value.toString(),
      per_page: perPage.value.toString(),
    });

    if (localSearchQuery.value.trim()) {
      params.set('q', localSearchQuery.value.trim());
    }

    if (entityFilter.value) {
      params.set('entity', entityFilter.value);
    }

    if (actionFilter.value) {
      params.set('action', actionFilter.value);
    }

    if (statusFilter.value) {
      params.set('status', statusFilter.value);
    }

    if (submitterFilter.value) {
      params.set('user_id', submitterFilter.value);
    }

    if (watchOnly.value && showWatchFilter.value) {
      params.set('watch', 'true');
    }

    // My Organization -> Curations lists the org's curations, also for a site
    // curator or admin, whom the API otherwise gives the whole site (oxjob #435,
    // ZD 8746). Site Admin -> Curations and /admin send no scope.
    if (curationBasePath.value === '/settings/curations') {
      params.set('scope', 'org');
    }

    const res = await axios.get(
      `${urlBase.userApi}/curations?${params.toString()}`,
      axiosConfig({ userAuth: true })
    );

    curations.value = res.data.results || [];
    totalCount.value = res.data.meta?.total_count || 0;
    totalPages.value = res.data.meta?.total_pages || 1;
    totalCountCapped.value = !!res.data.meta?.total_count_capped;
    rememberSubmitters(curations.value);
    resolveEntities(curations.value);
  } catch (e) {
    error.value = e?.response?.data?.message || 'Failed to fetch curations.';
    curations.value = [];
  } finally {
    loading.value = false;
  }
}

function debouncedSearch() {
  loading.value = true;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    page.value = 1;
    fetchCurations();
  }, 300);
}

function clearSearch() {
  localSearchQuery.value = '';
  page.value = 1;
  fetchCurations();
}

function prevPage() {
  if (page.value > 1) {
    page.value--;
    fetchCurations();
  }
}

function nextPage() {
  if (hasNextPage.value) {
    page.value++;
    fetchCurations();
  }
}

// Watch filter changes
watch(entityFilter, () => {
  page.value = 1;
  fetchCurations();
});

watch(actionFilter, () => {
  page.value = 1;
  fetchCurations();
});

watch(statusFilter, () => {
  page.value = 1;
  fetchCurations();
});

watch(submitterFilter, () => {
  page.value = 1;
  fetchCurations();
});

watch(watchOnly, (on) => {
  page.value = 1;
  const query = { ...route.query };
  if (on) query.watch = 'true'; else delete query.watch;
  router.replace({ query });
  fetchCurations();
});

// Load curations on mount
onMounted(() => {
  fetchCurations();
  loadOrgMembers();
});
</script>

<style scoped lang="scss">
.curation-table {
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 6px;

  :deep(thead th) {
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: rgba(0, 0, 0, 0.55);
  }

  :deep(td) {
    font-size: 14px;
  }

  .col-status {
    width: 48px;
    text-align: center;
  }

  .col-created {
    white-space: nowrap;
  }
}

.cur-property {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 260px;
  color: rgba(0, 0, 0, 0.7);
  cursor: default;
}

.cur-property-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.cur-action-icon {
  flex-shrink: 0;
}

.cur-trunc-cell {
  display: inline-block;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

.cur-owner-link {
  color: inherit;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.cur-created-link {
  color: rgba(0, 0, 0, 0.6);
  text-decoration: none;
  white-space: nowrap;

  &:hover {
    color: rgba(0, 0, 0, 0.9);
    text-decoration: underline;
  }
}

.search-field {
  max-width: 320px;
  flex-shrink: 0;

  :deep(.v-field) {
    border-radius: 6px;
  }
}

.filter-select {
  max-width: 150px;
}

/* "Not seen live yet" (oxjob #2009) wrapped to three lines at 150px. */
.filter-select--status {
  max-width: 210px;
}

/* Watch list (oxjob #3033) */
.watch-reason {
  font-size: 11px;
  line-height: 1.3;
  color: #9a6700;
  max-width: 110px;
}

/* Submitted by (oxjob #435): names are longer than the other filters' words. */
.filter-select--submitter {
  max-width: 220px;
}

.cur-owner-filter {
  margin-left: 2px;
  opacity: 0.5;
  vertical-align: middle;

  &:hover,
  &:focus-visible {
    opacity: 1;
  }
}
</style>
