<template>
  <div>
    <v-card variant="outlined" class="pa-4 mb-10 mt-n2 bg-white">
      <!-- Search row -->
      <div class="d-flex align-center flex-wrap ga-2 mb-3">
        <span class="text-body-2 text-grey-darken-1">Show affiliations that contain</span>
        <v-text-field
          v-model="searchQuery"
          placeholder="anything"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          density="compact"
          hide-details
          clearable
          autocomplete="off"
          name="affiliation-search-nofill"
          class="search-field"
          @update:model-value="debouncedSearch"
        >
          <template #append-inner>
            <v-tooltip location="top" aria-label="Suggest names to search">
              <template v-slot:activator="{ props: tooltipProps }">
                <v-icon
                  v-bind="tooltipProps"
                  size="20"
                  :disabled="!institutionId"
                  :class="{ 'text-disabled': !institutionId }"
                  style="cursor: pointer; opacity: 0.6;"
                  @click.stop="openSuggestionsDialog"
                >
                  mdi-auto-fix
                </v-icon>
              </template>
              Suggest names to search
            </v-tooltip>
          </template>
        </v-text-field>
      </div>

      <!-- Filter row -->
      <div class="d-flex align-center ga-2">
        <span class="text-body-2 text-grey-darken-1 text-no-wrap">and are</span>
        <v-select
          v-model="matchingFilter"
          :items="linkFilterOptions"
          variant="outlined"
          density="compact"
          hide-details
          class="link-filter-select"
        />
        <div class="flex-grow-1" style="min-width: 0;">
          <slot name="institution-selector" />
        </div>
      </div>
    </v-card>

    <!-- Results Info Row -->
    <div class="d-flex align-center mb-3">
      <!-- Results count or selection count -->
      <span v-if="selectedIds.size > 0" class="text-body-2 font-weight-bold">
        {{ selectedIds.size }} affiliation{{ selectedIds.size === 1 ? '' : 's' }} selected
      </span>
      <span v-else class="text-body-2 text-grey-darken-1">
        {{ resultsRangeText }}
      </span>

      <!-- Selection actions -->
      <template v-if="selectedIds.size > 0">
        <v-tooltip location="top" aria-label="Link to target institution">
          <template v-slot:activator="{ props }">
            <v-btn
              v-bind="props"
              variant="outlined"
              size="small"
              class="ml-4"
              :loading="isCurating"
              :disabled="isCurating"
              @click="submitCurations('add')"
            >
              Link
            </v-btn>
          </template>
          Link to target institution
        </v-tooltip>

        <v-tooltip location="top" aria-label="Unlink from target institution">
          <template v-slot:activator="{ props }">
            <v-btn
              v-bind="props"
              variant="outlined"
              size="small"
              class="ml-2"
              :loading="isCurating"
              :disabled="isCurating"
              @click="submitCurations('remove')"
            >
              Unlink
            </v-btn>
          </template>
          Unlink from target institution
        </v-tooltip>
      </template>

      <v-spacer />

      <!-- Export button -->
      <v-btn
        variant="text"
        size="small"
        @click="handleExport"
      >
        Export CSV
      </v-btn>
    </div>

    <!-- Results Table -->
    <v-card flat variant="outlined" class="bg-white">
      <!-- Loading progress bar (always reserve space to prevent layout shift) -->
      <div style="height: 2px;">
        <v-progress-linear
          v-if="isLoading"
          indeterminate
          color="primary"
          height="2"
        />
      </div>

      <v-card-text v-if="error && !affiliations.length" class="py-8">
        <v-alert type="error" variant="tonal">
          {{ error }}
        </v-alert>
      </v-card-text>

      <v-card-text v-else-if="!affiliations.length && !isLoading" class="py-8 text-center text-grey">
        <template v-if="!institutionId">
          Select an institution to view affiliations.
        </template>
        <template v-else>
          No affiliations found.
        </template>
      </v-card-text>

      <v-table v-else :class="{ 'table-loading': isLoading }" hover class="affiliations-table">
        <thead>
          <tr>
            <th class="px-3" style="width: 56px;">
              <v-checkbox
                :model-value="selectionState"
                :indeterminate="selectionState === 'indeterminate'"
                hide-details
                density="compact"
                @click="toggleSelectAll"
              />
            </th>
            <th>Affiliation statement</th>
            <th style="width: 120px;">Works count</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(affiliation, index) in affiliations"
            :key="affiliation.raw_affiliation_string || index"
            class="ras-row"
          >
            <!-- Selection cell. Fixed width so the 28px checkbox control never overflows
                 into the statement cell (at 26px it did, and the overflowing half of the
                 checkbox then triggered the works dialog instead of the tick; ZD 23906). -->
            <td style="vertical-align: top; width: 56px;" class="px-3 py-3" @click.stop>
              <v-checkbox
                :model-value="selectedIds.has(affiliation.raw_affiliation_string)"
                hide-details
                density="compact"
                @update:model-value="toggleSelection(affiliation.raw_affiliation_string, $event)"
              />
            </td>
            <td class="py-3" @click="openWorksDialog(affiliation)">
              <div class="d-flex align-center flex-wrap" style="gap: 6px;">
                <!-- The searched words, marked like Ctrl+F (oxjob #1364, ZD 24627) -->
                <span>
                  <template v-for="(seg, i) in segmentsFor(affiliation.raw_affiliation_string)" :key="i">
                    <mark v-if="seg.hit" class="ras-hit">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template>
                  </template>
                </span>
                <span
                  v-if="getPendingCuration(affiliation)"
                  class="curation-label"
                  @click.stop="goToCuration(getPendingCuration(affiliation).id)"
                >
                  <span class="curation-dot"></span>
                  {{ statusMeta(getPendingCuration(affiliation)).label }}
                </span>
              </div>
            </td>
            <td class="py-3" @click="openWorksDialog(affiliation)">
              {{ affiliation.works_count ? affiliation.works_count.toLocaleString() : '0' }}
            </td>
          </tr>
        </tbody>
      </v-table>

      <!-- Pagination -->
      <div v-if="affiliations.length" class="d-flex flex-column align-center pa-3 border-t">
        <v-pagination
          v-model="currentPage"
          :length="totalPages"
          :total-visible="7"
          density="compact"
        />
        <div v-if="isPastPageLimit" class="text-body-2 text-grey-darken-1 mt-1">
          Past page {{ MAX_PAGES }}, pages open one at a time, in order.
        </div>
      </div>
    </v-card>

    <!-- Export Progress Dialog -->
    <v-dialog v-model="showExportDialog" max-width="400" persistent>
      <v-card>
        <v-card-title>Exporting CSV</v-card-title>
        <v-card-text>
          <div class="mb-4">
            {{ exportProgressText }}
          </div>
          <v-progress-linear
            :model-value="exportProgress"
            color="primary"
            height="8"
            rounded
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="cancelExport">Cancel</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Export Limit Warning Dialog -->
    <v-dialog v-model="showExportLimitDialog" max-width="400">
      <v-card>
        <v-card-title>Export Limit</v-card-title>
        <v-card-text>
          The maximum export size is {{ MAX_EXPORT_ROWS.toLocaleString() }} rows. Your current result set has {{ totalResults.toLocaleString() }} rows.
          Only the first {{ MAX_EXPORT_ROWS.toLocaleString() }} rows will be exported.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="showExportLimitDialog = false">Cancel</v-btn>
          <v-btn color="primary" @click="confirmExport">Export first {{ MAX_EXPORT_ROWS.toLocaleString() }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Works Detail Dialog -->
    <RasWorksDialog v-model="showWorksDialog" :ras-text="selectedRas" />

    <!-- Search Suggestions Dialog -->
    <v-dialog v-model="showSuggestionsDialog" max-width="480">
      <v-card>
        <v-card-title class="d-flex align-center pa-4">
          <span class="text-body-1 font-weight-medium">Name variations</span>
          <v-spacer />
          <v-btn icon variant="text" size="small" @click="showSuggestionsDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-divider />

        <div v-if="isFetchingSuggestions" class="d-flex justify-center pa-6">
          <v-progress-circular indeterminate size="24" />
        </div>
        <v-card-text v-else-if="suggestionsError" class="py-6">
          <v-alert type="error" variant="tonal">{{ suggestionsError }}</v-alert>
        </v-card-text>
        <v-card-text v-else-if="suggestions.length === 0" class="py-6 text-center text-grey">
          No alternate names found for this institution.
        </v-card-text>
        <v-list v-else density="compact" class="suggestions-list">
          <v-list-item
            v-for="(name, index) in suggestions"
            :key="index"
            @click="applySuggestion(name)"
          >
            <v-list-item-title class="text-body-2">{{ name }}</v-list-item-title>
          </v-list-item>
        </v-list>

        <v-divider v-if="suggestions.length > 0" />
        <v-card-actions class="px-4">
          <span class="text-caption text-grey-darken-1">
            {{ suggestions.length }} variation{{ suggestions.length === 1 ? '' : 's' }}
          </span>
          <v-spacer />
          <v-btn variant="text" size="small" @click="showSuggestionsDialog = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import RasWorksDialog from './RasWorksDialog.vue';
import { statusMeta } from '@/composables/useCurationDescriptor';
import { parseSearchTerms, highlightSegments } from '@/utils/highlightTerms';
import { booleanWordsToSimpleQuery } from '@/utils/booleanWords';

defineOptions({ name: 'AffiliationMatchingPanel' });

const props = defineProps({
  institutionId: {
    type: String,
    default: null,
  },
  isSiteWide: {
    type: Boolean,
    default: false,
  },
});

const store = useStore();
const route = useRoute();
const router = useRouter();

// URL status mapping
const statusToUrl = { matching: 'linked', not_matching: 'unlinked' };
const urlToStatus = { linked: 'matching', unlinked: 'not_matching' };

// State
const affiliations = ref([]);
const isLoading = ref(false);
const error = ref(null);
const searchQuery = ref(route.query.search || '');
const currentPage = ref(1);
const perPage = ref(100);
const totalResults = ref(0);
const selectedIds = ref(new Set());
const showExportLimitDialog = ref(false);
const showExportDialog = ref(false);
const exportProgress = ref(0);
const exportedCount = ref(0);
const exportTotalTarget = ref(0);
let exportAbortController = null;
const isCurating = ref(false);
const pendingCurations = ref(new Map()); // Map of entity_id -> { id, action }
const showWorksDialog = ref(false);
const selectedRas = ref('');
const showSuggestionsDialog = ref(false);
const suggestions = ref([]);
// The words of the search the shown rows came from (not the box as the user types on).
const shownTerms = ref([]);
const segmentsFor = (text) => highlightSegments(text, shownTerms.value);
const isFetchingSuggestions = ref(false);
const suggestionsError = ref(null);
const suggestionsCache = ref(null);

// Fetch user's pending curations from API
async function fetchUserCurations() {
  try {
    let url = `${urlBase.userApi}/curations?per_page=1000&status=pending,timed_out`;
    if (props.institutionId) {
      url += `&value=https://openalex.org/${props.institutionId}`;
    }
    const res = await axios.get(
      url,
      axiosConfig({ userAuth: true })
    );

    // Populate pendingCurations map
    const curations = res.data.results || [];
    curations.forEach(c => {
      if (c.entity === 'ras') {
        pendingCurations.value.set(c.entity_id, { id: c.id, action: c.action, status: c.status });
      }
    });
  } catch (err) {
    console.error('Error fetching user curations:', err);
  }
}

// fetchUserCurations is called via the institutionId watcher (immediate: true)

const exportProgressText = computed(() => {
  return `Exported ${exportedCount.value.toLocaleString()} of ${exportTotalTarget.value.toLocaleString()} rows...`;
});

// Filter state (initialize from URL if present)
const matchingFilter = ref(urlToStatus[route.query.status] || 'matching');

// Link filter options for inline select
const linkFilterOptions = [
  { title: 'linked to', value: 'matching' },
  { title: 'unlinked to', value: 'not_matching' },
];

// /raw-affiliation-strings pages by number only up to page 100 (a later page
// answered 400 and blanked the list: INRAE's 129K linked strings, oxjob #1823).
// Past that the editor follows meta.next_cursor, one page at a time, so the
// pager offers each page once its cursor is known.
const MAX_PAGES = 100;
const pageCursors = ref(new Map()); // page number past MAX_PAGES -> cursor that fetches it
let pageCursorsSearch = '';

// CSV exports walk cursors 1,000 rows at a time (129K rows in about a minute).
const MAX_EXPORT_ROWS = 1000000;
const EXPORT_PER_PAGE = 1000;

const totalPages = computed(() => {
  const reachable = Math.max(MAX_PAGES, ...pageCursors.value.keys());
  return Math.min(Math.ceil(totalResults.value / perPage.value) || 1, reachable);
});

const isPastPageLimit = computed(() => totalResults.value > MAX_PAGES * perPage.value);

const resultsRangeText = computed(() => {
  if (totalResults.value === 0) return '0 affiliations';
  const start = (currentPage.value - 1) * perPage.value + 1;
  const end = Math.min(currentPage.value * perPage.value, totalResults.value);
  return `${start}-${end} of ${totalResults.value.toLocaleString()} affiliations`;
});

const selectionState = computed(() => {
  if (selectedIds.value.size === 0) return false;
  if (selectedIds.value.size === affiliations.value.length) return true;
  return 'indeterminate';
});

// Methods
function normalizeInstitutionId(id) {
  if (!id) return null;
  let normalized = id;
  // Remove URL prefix
  if (normalized.startsWith('https://openalex.org/')) {
    normalized = normalized.replace('https://openalex.org/', '');
  }
  // Remove entity type prefix (e.g., "INSTITUTIONS/" or "institutions/")
  if (normalized.toUpperCase().startsWith('INSTITUTIONS/')) {
    normalized = normalized.substring('INSTITUTIONS/'.length);
  }
  // Ensure uppercase for consistency
  return normalized.toUpperCase();
}

function isMatchedToTargetInstitution(affiliation) {
  if (!props.institutionId) return false;
  const targetIdNormalized = normalizeInstitutionId(props.institutionId);
  return affiliation.institution_ids_final?.some(id =>
    normalizeInstitutionId(id) === targetIdNormalized
  ) || false;
}

function getPendingCuration(affiliation) {
  return pendingCurations.value.get(affiliation.raw_affiliation_string) || null;
}

function getWorksSearchUrl(rasText) {
  // Build URL to filter works by exact raw affiliation string match
  // Use quotes around the RAS to preserve commas in the filter value
  // include_xpac=true shows ALL works (core + expansion); the API defaults to
  // core only, and our dashboard counts include expansion works. Replaces the
  // deprecated/unlisted `is_xpac:true|false` filter (#498) — same result set.
  const encodedRas = encodeURIComponent(`"${rasText}"`);
  return `/works?filter=raw_affiliation_strings:${encodedRas}&include_xpac=true`;
}

function goToCuration(curationId) {
  let basePath = '/settings';
  if (route.path.startsWith('/admin')) {
    basePath = '/admin';
  } else if (route.path.startsWith('/settings/site-')) {
    basePath = '/settings/site-';
  }
  router.push(`${basePath}curations/${curationId}`);
}

function openWorksDialog(affiliation) {
  selectedRas.value = affiliation.raw_affiliation_string;
  showWorksDialog.value = true;
}

function openSuggestionsDialog() {
  showSuggestionsDialog.value = true;
  fetchSuggestions();
}

async function fetchSuggestions() {
  if (!props.institutionId) return;
  if (suggestionsCache.value?.institutionId === props.institutionId) {
    suggestions.value = suggestionsCache.value.names;
    return;
  }
  isFetchingSuggestions.value = true;
  suggestionsError.value = null;
  suggestions.value = [];
  try {
    const res = await axios.get(
      `https://api.openalex.org/institutions/${props.institutionId}`,
      axiosConfig()
    );
    const displayName = res.data.display_name || '';
    // ROR acronyms (CIHAM, IAO) are names curators search for too (ZD 26466, oxjob #1924).
    const alternatives = [
      ...(res.data.display_name_acronyms || []),
      ...(res.data.display_name_alternatives || []),
    ];
    const seen = new Set([displayName.toLowerCase()]);
    const deduped = [];
    for (const name of alternatives) {
      const lower = name.toLowerCase();
      if (!seen.has(lower)) { seen.add(lower); deduped.push(name); }
    }
    deduped.sort((a, b) => a.localeCompare(b));
    suggestions.value = deduped;
    suggestionsCache.value = { institutionId: props.institutionId, names: deduped };
  } catch (err) {
    console.error('Error fetching institution suggestions:', err);
    suggestionsError.value = 'Failed to load name variations.';
  } finally {
    isFetchingSuggestions.value = false;
  }
}

function applySuggestion(name) {
  showSuggestionsDialog.value = false;
  searchQuery.value = name;
  currentPage.value = 1;
  fetchAffiliations();
  updateUrlParams();
}

function updateUrlParams() {
  const query = { ...route.query };
  if (searchQuery.value) {
    query.search = searchQuery.value;
  } else {
    delete query.search;
  }
  const urlStatus = statusToUrl[matchingFilter.value];
  if (urlStatus) {
    query.status = urlStatus;
  } else {
    delete query.status;
  }
  router.replace({ query }).catch(() => {});
}

function toggleSelectAll() {
  if (selectedIds.value.size === affiliations.value.length) {
    selectedIds.value = new Set();
  } else {
    selectedIds.value = new Set(affiliations.value.map(a => a.raw_affiliation_string));
  }
}

function toggleSelection(id, selected) {
  const newSet = new Set(selectedIds.value);
  if (selected) {
    newSet.add(id);
  } else {
    newSet.delete(id);
  }
  selectedIds.value = newSet;
}

let searchTimeout = null;
function debouncedSearch() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    currentPage.value = 1;
    fetchAffiliations();
    updateUrlParams();
  }, 300);
}

// The current search and link filter, without paging.
function searchParams() {
  const params = new URLSearchParams();
  if (searchQuery.value) {
    // AND, OR and NOT typed as words become the search's own operators (oxjob #3120).
    params.set('q', booleanWordsToSimpleQuery(searchQuery.value));
  }
  if (matchingFilter.value === 'matching' && props.institutionId) {
    params.set('matched-institutions', props.institutionId);
  } else if (matchingFilter.value === 'not_matching' && props.institutionId) {
    params.set('unmatched-institutions', props.institutionId);
  }
  return params;
}

async function fetchAffiliations() {
  if (!props.institutionId) {
    affiliations.value = [];
    totalResults.value = 0;
    isLoading.value = false;
    return;
  }

  isLoading.value = true;
  error.value = null;

  try {
    const params = searchParams();
    const search = params.toString();
    const terms = parseSearchTerms(params.get('q'));
    if (search !== pageCursorsSearch) {
      pageCursors.value = new Map();
      pageCursorsSearch = search;
    }
    const page = currentPage.value;
    if (page > MAX_PAGES) {
      const cursor = pageCursors.value.get(page);
      if (!cursor) {
        currentPage.value = MAX_PAGES;
        return;
      }
      params.set('cursor', cursor);
    } else {
      params.set('page', page);
    }

    const response = await axios.get(
      `${urlBase.api}/raw-affiliation-strings?${params.toString()}`,
      axiosConfig()
    );

    const nextCursor = response.data.meta?.next_cursor;
    if (nextCursor && page >= MAX_PAGES && search === pageCursorsSearch) {
      pageCursors.value = new Map(pageCursors.value).set(page + 1, nextCursor);
    }

    affiliations.value = response.data.results || [];
    shownTerms.value = terms;
    totalResults.value = response.data.meta?.count || 0;
    selectedIds.value = new Set();
  } catch (err) {
    console.error('Error fetching affiliations:', err);
    error.value = err?.response?.data?.message || err?.response?.data?.error || 'Failed to load affiliations.';
    affiliations.value = [];
    totalResults.value = 0;
  } finally {
    isLoading.value = false;
  }
}

function handleExport() {
  if (totalResults.value > MAX_EXPORT_ROWS) {
    showExportLimitDialog.value = true;
  } else {
    startExport();
  }
}

function confirmExport() {
  showExportLimitDialog.value = false;
  startExport();
}

function startExport() {
  exportAbortController = new AbortController();
  exportProgress.value = 0;
  exportedCount.value = 0;
  exportTotalTarget.value = Math.min(totalResults.value, MAX_EXPORT_ROWS);
  showExportDialog.value = true;
  exportToCsv();
}

function cancelExport() {
  if (exportAbortController) {
    exportAbortController.abort();
  }
  showExportDialog.value = false;
}

async function exportToCsv() {
  const delayBetweenRequests = 100;
  const maxRetries = 3;
  const rows = [];
  let cursor = '*';

  try {
    while (cursor && rows.length < MAX_EXPORT_ROWS) {
      if (exportAbortController?.signal.aborted) {
        return;
      }

      const params = searchParams();
      params.set('per_page', EXPORT_PER_PAGE);
      params.set('cursor', cursor);

      let response = null;
      let lastError = null;
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          const config = {
            ...axiosConfig(),
            signal: exportAbortController?.signal
          };

          response = await axios.get(
            `${urlBase.api}/raw-affiliation-strings?${params.toString()}`,
            config
          );
          break;
        } catch (err) {
          lastError = err;
          if (err.name === 'AbortError' || err.name === 'CanceledError') {
            throw err;
          }
          if (attempt < maxRetries - 1) {
            await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
          }
        }
      }

      if (!response) {
        throw lastError || new Error('Failed to fetch after retries');
      }

      // Rows go straight to CSV lines: a full walk can be hundreds of
      // thousands of rows.
      const results = response.data.results || [];
      for (const item of results) {
        rows.push(csvRow(item));
      }

      exportedCount.value = Math.min(rows.length, MAX_EXPORT_ROWS);
      exportProgress.value = (exportedCount.value / exportTotalTarget.value) * 100;

      cursor = results.length ? response.data.meta?.next_cursor : null;
      if (cursor) {
        await new Promise(resolve => setTimeout(resolve, delayBetweenRequests));
      }
    }

    if (exportAbortController?.signal.aborted) {
      return;
    }

    rows.length = Math.min(rows.length, MAX_EXPORT_ROWS);

    downloadCsv([csvHeader(), ...rows].join('\n'), 'affiliations-export.csv');

    showExportDialog.value = false;
    store.commit('snackbar', `Exported ${rows.length.toLocaleString()} affiliations`);
  } catch (err) {
    if (err.name === 'AbortError' || err.name === 'CanceledError') {
      return;
    }
    console.error('Error exporting:', err);
    showExportDialog.value = false;
    store.commit('snackbar', 'Failed to export affiliations');
  }
}

const CSV_COLUMNS = [
  { key: 'raw_affiliation_string', header: 'Affiliation statement' },
  { key: 'works_count', header: 'Works Count' },
  { key: 'institution_ids_final', header: 'Institution IDs', transform: (val) => val?.join('|') || '' },
];

function csvHeader() {
  return CSV_COLUMNS.map(c => `"${c.header}"`).join(',');
}

function csvRow(item) {
  return CSV_COLUMNS.map(col => {
    let value = item[col.key];
    if (col.transform) {
      value = col.transform(value);
    }
    if (value === null || value === undefined) {
      value = '';
    }
    return `"${String(value).replace(/"/g, '""')}"`;
  }).join(',');
}

function downloadCsv(content, filename) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function submitCurations(action) {
  if (selectedIds.value.size === 0) return;

  isCurating.value = true;

  try {
    // Build curations array from selected affiliations
    const curations = Array.from(selectedIds.value).map(rasText => ({
      entity: 'ras',
      entity_id: rasText,
      property: 'institution_ids',
      action: action,
      ...(props.institutionId ? { value: `https://openalex.org/${props.institutionId}` } : {}),
    }));

    const endpoint = `${urlBase.userApi}/curations`;

    // Bulk POST returns 207 Multi-Status with per-item results (oxjob #291).
    // We commit the rows that succeeded, report skipped no-ops separately,
    // and surface any per-item errors — instead of the pre-#291 behavior
    // where one no-op rolled back the whole batch via a 409.
    const response = await axios.post(
      endpoint,
      curations,
      axiosConfig({ userAuth: true })
    );

    const items = response.data?.results || [];
    const created = [];
    let skipped = 0;
    let errored = 0;
    items.forEach((it) => {
      if (it.curation) created.push(it.curation);
      else if (it.skipped) skipped += 1;
      else if (it.status >= 400) errored += 1;
    });

    const actionLabel = action === 'add' ? 'link' : 'unlink';
    const parts = [];
    if (created.length) {
      parts.push(`Curation submitted: ${created.length} ${actionLabel} request${created.length === 1 ? '' : 's'} pending daily sync`);
    }
    if (skipped) {
      const reason = action === 'add'
        ? `${skipped} already linked — no change needed.`
        : `${skipped} not linked — nothing to remove.`;
      parts.push(reason);
    }
    if (errored) {
      parts.push(`${errored} couldn't be submitted.`);
    }
    if (parts.length) store.commit('snackbar', parts.join(' '));

    // Track pending curations for UI indicator (only the rows that actually
    // committed; skipped/error items aren't in the DB).
    created.forEach(c => {
      pendingCurations.value.set(c.entity_id, { id: c.id, action: c.action, status: c.status });
    });

    // Clear selection after success
    selectedIds.value = new Set();
  } catch (err) {
    console.error('Error submitting curations:', err);
    const message = err?.response?.data?.message || 'Failed to submit curations';
    store.commit('snackbar', message);
  } finally {
    isCurating.value = false;
  }
}

// Watchers
let initialLoadDone = false;
watch(() => props.institutionId, (newId) => {
  currentPage.value = 1;
  if (initialLoadDone) {
    matchingFilter.value = 'matching';
  }
  // Only mark initial load done once we have a real institution ID.
  // Admin page starts with null then sets the ID after fetching from URL param —
  // we don't want that second call to reset the filter restored from URL.
  if (newId) {
    initialLoadDone = true;
  }
  pendingCurations.value.clear();
  suggestionsCache.value = null;
  fetchUserCurations();
  fetchAffiliations();
}, { immediate: true });

watch(matchingFilter, () => {
  currentPage.value = 1;
  fetchAffiliations();
  updateUrlParams();
});

watch(currentPage, () => {
  fetchAffiliations();
});
</script>

<style scoped>
.border-t {
  border-top: 1px solid rgba(0, 0, 0, 0.12);
}

.search-field {
  flex: 1;
  min-width: 200px;
}

.link-filter-select {
  max-width: 160px;
  flex-shrink: 0;
}

.table-loading {
  opacity: 0.5;
  pointer-events: none;
}

.affiliations-table :deep(.v-table__wrapper) {
  overflow-x: hidden;
}

.affiliations-table :deep(td),
.affiliations-table :deep(th) {
  white-space: normal;
  word-break: break-word;
}

.ras-row {
  cursor: pointer;
}

.curation-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 500;
  color: #8B8B8B;
  cursor: pointer;
  padding: 2px 0;
}

.curation-label:hover {
  color: #6B6B6B;
}

.ras-hit {
  background-color: #fff3a3;
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.curation-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #D97706;
  flex-shrink: 0;
}

.suggestions-list {
  max-height: 50vh;
  overflow-y: auto;
}
</style>
