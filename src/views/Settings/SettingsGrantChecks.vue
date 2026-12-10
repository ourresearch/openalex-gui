<template>
  <div>
    <router-link to="/settings/grants" class="text-body-2 text-medium-emphasis back-link">
      <v-icon size="14">mdi-chevron-left</v-icon> Grant reporting
    </router-link>
    <div class="d-flex align-center ga-2 mt-3 mb-2">
      <h1 class="text-h5 font-weight-bold">Check my funding links</h1>
      <v-chip size="x-small" variant="outlined" color="warning">Alpha</v-chip>
    </div>
    <p class="text-body-2 text-grey-darken-1 mb-6">
      We compared the funders and grants on your works with the publishers' funding records, your co-authors' grants and
      the works' full text. Here is what looks wrong and what looks missing, with the reason for each. One click fixes it;
      changes go live in 1–2 days and the latest change wins.
    </p>

    <v-card v-if="!authorId" variant="outlined" class="rounded-o pa-5">
      <div class="font-weight-bold mb-1">Claim your author profile first</div>
      <div class="text-body-2 text-medium-emphasis mb-3">These checks read the works on your OpenAlex author profile.</div>
      <v-btn variant="flat" color="primary" to="/settings/profile">Go to your profile settings</v-btn>
    </v-card>

    <div v-else-if="loading" class="pa-6 text-center">
      <v-progress-circular indeterminate size="24" width="2" color="grey" />
      <div class="text-body-2 text-medium-emphasis mt-3">{{ step }}…</div>
    </div>

    <template v-else>
      <div class="text-caption text-medium-emphasis mb-4">
        Checked {{ ev.works?.length || 0 }} works · {{ depositCount }} with a publisher funding record ·
        {{ ev.coGrants?.length || 0 }} grants held by you or your co-authors.
        <a href="#" @click.prevent="run">Check again</a>
      </div>

      <section class="mb-8">
        <div class="section-head">
          Check these links <span class="count">{{ openFlags.length }}</span>
        </div>
        <div class="text-body-2 text-medium-emphasis mb-3">Funders and grants on your works that probably don't belong there.</div>
        <link-check-filters v-model="flagFilters" :items="openFlags" :levels="FLAG_LEVELS" />
        <v-card v-if="!openFlags.length" variant="outlined" class="rounded-o pa-4 text-body-2">Nothing looks wrong.</v-card>
        <v-card v-else-if="!shownFlags.length" variant="outlined" class="rounded-o pa-4 text-body-2">None match these filters.</v-card>
        <v-card v-else variant="outlined" class="rounded-o list" data-test="flag-list">
          <div v-for="s in pagedFlags" :key="s.key" class="row">
            <div class="d-flex flex-wrap align-center ga-2 mb-1">
              <v-chip size="x-small" variant="flat" :color="s.strong ? 'error' : 'warning'">{{ s.strong ? 'Likely wrong' : 'Worth a check' }}</v-chip>
              <span class="text-body-2 font-weight-bold">
                {{ s.kind === 'award' ? 'Grant' : 'Funder' }}:
                <router-link :to="s.kind === 'award' ? `/awards/${s.id}` : `/funders/${s.id}`">{{ s.name }}</router-link>
                <span v-if="s.funderName" class="text-medium-emphasis font-weight-regular"> · {{ s.funderName }}</span>
              </span>
            </div>
            <div class="text-body-2 work-title">
              on <router-link :to="`/works/${shortWorkId(s.work.id)}`">{{ s.work.display_name || 'Untitled' }}</router-link>
              <span class="text-medium-emphasis"> · {{ s.work.publication_year }}</span>
            </div>
            <a href="#" class="why text-caption" :aria-expanded="isOpen(s)" @click.prevent="toggle(s)">
              {{ isOpen(s) ? 'Hide why' : `Why? (${s.reasons.length} ${s.reasons.length === 1 ? 'reason' : 'reasons'})` }}
              <v-icon size="14">{{ isOpen(s) ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
            </a>
            <ul v-if="isOpen(s)" class="reasons">
              <li v-for="(r, i) in s.reasons" :key="i">{{ r }}</li>
            </ul>
            <div class="d-flex flex-wrap ga-2 align-center">
              <template v-if="stateOf(s) === 'remove'">
                <v-chip size="small" variant="outlined" color="success" prepend-icon="mdi-check">Removed · live in 1–2 days</v-chip>
                <v-btn size="small" variant="text" :loading="busy(s)" @click="undo(s)">Undo</v-btn>
              </template>
              <template v-else>
                <v-btn size="small" variant="flat" color="primary" :loading="busy(s)" @click="apply(s, 'remove')">
                  Remove {{ s.kind === 'award' ? 'grant' : 'funder' }}
                </v-btn>
                <v-btn size="small" variant="text" @click="dismiss(s)">It's right</v-btn>
              </template>
            </div>
          </div>
        </v-card>
        <div v-if="shownFlags.length > pagedFlags.length" class="more">
          Showing {{ pagedFlags.length }} of {{ shownFlags.length }} ·
          <a href="#" @click.prevent="flagLimit += PAGE_SIZE">Show {{ Math.min(PAGE_SIZE, shownFlags.length - pagedFlags.length) }} more</a>
        </div>
      </section>

      <section class="mb-8">
        <div class="section-head">
          Possibly missing <span class="count">{{ openMissing.length }}</span>
        </div>
        <div class="text-body-2 text-medium-emphasis mb-3">
          Funders and grants that may belong on your works: named in their funding records or full text, or held by
          an author while the work was written.
        </div>
        <link-check-filters v-model="missingFilters" :items="openMissing" :levels="MISSING_LEVELS" />
        <v-card v-if="!openMissing.length" variant="outlined" class="rounded-o pa-4 text-body-2">Nothing found.</v-card>
        <v-card v-else-if="!shownMissing.length" variant="outlined" class="rounded-o pa-4 text-body-2">None match these filters.</v-card>
        <v-card v-else variant="outlined" class="rounded-o list" data-test="missing-list">
          <div v-for="s in pagedMissing" :key="s.key" class="row">
            <div class="d-flex flex-wrap align-center ga-2 mb-1">
              <v-chip size="x-small" :variant="s.strong ? 'flat' : 'outlined'" color="success">{{ s.strong ? 'Strong match' : 'Possible' }}</v-chip>
              <span class="text-body-2 font-weight-bold">
                {{ s.kind === 'award' ? 'Grant' : 'Funder' }}:
                <router-link v-if="s.id" :to="s.kind === 'award' ? `/awards/${s.id}` : `/funders/${s.id}`">{{ s.name }}</router-link>
                <span v-else>{{ s.name }}</span>
                <span v-if="s.funderName" class="text-medium-emphasis font-weight-regular"> · {{ s.funderName }}</span>
              </span>
            </div>
            <div class="text-body-2 work-title">
              on <router-link :to="`/works/${shortWorkId(s.work.id)}`">{{ s.work.display_name || 'Untitled' }}</router-link>
              <span class="text-medium-emphasis"> · {{ s.work.publication_year }}</span>
            </div>
            <a href="#" class="why text-caption" :aria-expanded="isOpen(s)" @click.prevent="toggle(s)">
              {{ isOpen(s) ? 'Hide why' : `Why? (${s.reasons.length} ${s.reasons.length === 1 ? 'reason' : 'reasons'})` }}
              <v-icon size="14">{{ isOpen(s) ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
            </a>
            <ul v-if="isOpen(s)" class="reasons">
              <li v-for="(r, i) in s.reasons" :key="i">{{ r }}</li>
            </ul>
            <div class="d-flex flex-wrap ga-2 align-center">
              <template v-if="s.kind === 'unmatched'">
                <v-btn size="small" variant="outlined" to="/support">Tell us about this funder</v-btn>
                <v-btn size="small" variant="text" @click="dismiss(s)">Hide</v-btn>
              </template>
              <template v-else-if="stateOf(s) === 'add'">
                <v-chip size="small" variant="outlined" color="success" prepend-icon="mdi-check">Added · live in 1–2 days</v-chip>
                <v-btn size="small" variant="text" :loading="busy(s)" @click="undo(s)">Undo</v-btn>
              </template>
              <template v-else>
                <v-btn size="small" variant="flat" color="primary" :loading="busy(s)" @click="apply(s, 'add')">
                  Add {{ s.kind === 'award' ? 'grant' : 'funder' }}
                </v-btn>
                <v-btn size="small" variant="text" @click="dismiss(s)">Not this one</v-btn>
              </template>
            </div>
          </div>
        </v-card>
        <div v-if="shownMissing.length > pagedMissing.length" class="more">
          Showing {{ pagedMissing.length }} of {{ shownMissing.length }} ·
          <a href="#" @click.prevent="missingLimit += PAGE_SIZE">Show {{ Math.min(PAGE_SIZE, shownMissing.length - pagedMissing.length) }} more</a>
        </div>
      </section>

      <div v-if="dismissedCount" class="text-caption text-medium-emphasis mb-4">
        {{ dismissedCount }} hidden in this browser. <a href="#" @click.prevent="clearDismissed">Show them again</a>
      </div>

      <v-expansion-panels variant="accordion" class="mb-6">
        <v-expansion-panel title="How we pick these">
          <v-expansion-panel-text class="text-body-2">
            <p class="mb-2">
              <b>Check these links</b> flags a funder the publisher's own funding record (Crossref or DataCite) leaves
              out; a funder based in a country where none of the authors work, especially a government ministry; two
              lookalike funders on one work; an acronym that usually means an award scheme (an NSERC "USRA" is a
              student award, not the Universities Space Research Association); and an organization the abstract names as
              what the work studies. A grant is flagged when the work came out before the grant began, long after it
              ended, or when the publisher gives other grant numbers. Evidence the link is right counts against a flag.
            </p>
            <p class="mb-0">
              <b>Possibly missing</b> lists funders the publisher's record names that OpenAlex doesn't link, funders
              from your other works or your co-authors' grants that the full text names, and grants an author held while
              the work was written, from a funder the work names. These are suggestions: nothing changes until you
              click.
            </p>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </template>
  </div>
</template>

<script setup>
// Check my funding links (oxjob #3033, alpha; #2144 part C): profile-level suggestions in both directions.
// Scoring: src/grantCuration/linkChecks.js; evidence: src/grantCuration/linkEvidence.js. Each click is the existing
// curation {entity:'works', entity_id:W, property:'funders'|'awards', action:'add'|'remove', value:F|G} (oxjob #2652).
// "It's right" / "Not this one" are kept in this browser only.
import { ref, computed, onMounted, watch } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { useFundingCurations } from '@/composables/useFundingCurations';
import { FUNDERS_PROPERTY, AWARDS_PROPERTY, shortWorkId } from '@/composables/fundingCurations';
import { checkLinks, findMissing } from '@/grantCuration/linkChecks';
import { gatherEvidence, myGrantSuggestions } from '@/grantCuration/linkEvidence';
import { filterSuggestions, FLAG_LEVELS, MISSING_LEVELS, EMPTY_FILTERS, PAGE_SIZE } from '@/grantCuration/linkFilters';
import LinkCheckFilters from '@/components/Grants/LinkCheckFilters.vue';

defineOptions({ name: 'SettingsGrantChecks' });
useHead({ title: 'Check my funding links' });

const store = useStore();
const authorId = computed(() => String(store.getters['user/userAuthorId'] || '').match(/A\d+/i)?.[0]?.toUpperCase());
const fetchRows = () => store.dispatch('user/fetchMyWorkCurations');
const funderCur = useFundingCurations(FUNDERS_PROPERTY, fetchRows);
const awardCur = useFundingCurations(AWARDS_PROPERTY, fetchRows);
const curFor = (s) => (s.kind === 'award' ? awardCur : funderCur);

const loading = ref(false);
const step = ref('Reading your works');
const ev = ref({});
const flags = ref([]);
const missing = ref([]);

const keyOf = (s) => `${s.kind}|${shortWorkId(s.work.id)}|${s.id || s.name}`;
const dismissKey = computed(() => `grantLinkChecksHidden:${store.state.user.id}`);
const dismissed = ref([]);
function readDismissed() {
  try { dismissed.value = JSON.parse(localStorage.getItem(dismissKey.value) || '[]'); } catch { dismissed.value = []; }
}
function writeDismissed() {
  try { localStorage.setItem(dismissKey.value, JSON.stringify(dismissed.value)); } catch { /* private mode */ }
}
const dismiss = (s) => { dismissed.value = [...new Set([...dismissed.value, s.key])]; writeDismissed(); };
const clearDismissed = () => { dismissed.value = []; writeDismissed(); };

const depositCount = computed(() => Object.values(ev.value.deposits || {}).filter((d) => d.funders?.length).length);
const openFlags = computed(() => flags.value.filter((s) => !dismissed.value.includes(s.key)));
const openMissing = computed(() => missing.value.filter((s) => !dismissed.value.includes(s.key)));
// Filters, paging (PAGE_SIZE at a time) and reasons behind "Why?" (oxjob #3033: less on screen by default).
const flagFilters = ref({ ...EMPTY_FILTERS });
const missingFilters = ref({ ...EMPTY_FILTERS });
const flagLimit = ref(PAGE_SIZE);
const missingLimit = ref(PAGE_SIZE);
const shownFlags = computed(() => filterSuggestions(openFlags.value, flagFilters.value));
const shownMissing = computed(() => filterSuggestions(openMissing.value, missingFilters.value));
const pagedFlags = computed(() => shownFlags.value.slice(0, flagLimit.value));
const pagedMissing = computed(() => shownMissing.value.slice(0, missingLimit.value));
watch(flagFilters, () => { flagLimit.value = PAGE_SIZE; });
watch(missingFilters, () => { missingLimit.value = PAGE_SIZE; });
const expanded = ref(new Set());
const isOpen = (s) => expanded.value.has(s.key);
const toggle = (s) => {
  const next = new Set(expanded.value);
  if (!next.delete(s.key)) next.add(s.key);
  expanded.value = next;
};

const dismissedCount = computed(() => [...flags.value, ...missing.value].filter((s) => dismissed.value.includes(s.key)).length);

const stateOf = (s) => (s.id ? curFor(s).changeFor(s.work.id, s.id)?.action || '' : '');
const busy = (s) => (s.id ? curFor(s).isBusy(s.work.id, s.id) : false);

async function apply(s, action) {
  const what = s.kind === 'award' ? `grant ${s.name}` : s.name;
  await curFor(s).change(s.work.id, s.id, action, {
    done: action === 'remove' ? `Removed ${what}. Live in 1–2 days.` : `Added ${what}. Live in 1–2 days.`,
    extra: { display_name: s.name },
  });
}
const undo = (s) => curFor(s).undo(s.work.id, s.id, { done: { remove: 'Undone: the link stays.', add: "Undone: the link won't be added." } });

async function run() {
  if (!authorId.value) return;
  loading.value = true;
  try {
    const e = await gatherEvidence(authorId.value, (label) => { step.value = label; });
    ev.value = e;
    if (!e.works?.length) { flags.value = []; missing.value = []; return; }
    flags.value = checkLinks(e).map((s) => ({ ...s, key: keyOf(s) }));
    const seen = new Set();
    missing.value = [...myGrantSuggestions({ ...e, myAuthorId: authorId.value }), ...findMissing({
      works: e.works, deposits: e.deposits, resolved: e.resolved, fulltextHits: e.fulltextHits,
      candidateFunders: e.candidates, coGrants: e.coGrants, myAuthorId: authorId.value,
    })].map((s) => ({ ...s, key: keyOf(s) }))
      .filter((s) => !seen.has(s.key) && seen.add(s.key))
      .sort((a, b) => b.score - a.score);
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  readDismissed();
  await Promise.all([run(), funderCur.reconcile(), awardCur.reconcile()]);
});
watch(authorId, run);
</script>

<style scoped>
.back-link { text-decoration: none; }
.section-head { font-size: 13px; font-weight: 700; letter-spacing: .3px; text-transform: uppercase; color: #444; margin-bottom: 4px; }
.count { display: inline-block; min-width: 20px; padding: 0 6px; margin-left: 4px; border-radius: 10px; background: #eee; text-align: center; font-size: 12px; }
.list { background: #fff; }
.row { padding: 12px 16px; border-bottom: 1px solid rgba(0, 0, 0, 0.08); }
.row:last-child { border-bottom: none; }
.work-title a { color: inherit; }
.reasons { margin: 6px 0 8px 18px; font-size: 13px; color: #555; }
.reasons li { margin-bottom: 2px; }
.why { display: inline-flex; align-items: center; gap: 2px; margin: 2px 0 8px; color: #555; text-decoration: none; }
.why:hover { text-decoration: underline; }
.why + .reasons { margin-top: 0; }
.more { margin-top: 8px; font-size: 13px; color: #666; }
.work-title { overflow-wrap: anywhere; }
</style>
