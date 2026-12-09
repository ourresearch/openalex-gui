<template>
  <div class="fv-tab">
    <funder-suggestions :funder="ctx.funder.value" />
    <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
    <v-alert v-else-if="error" type="info" variant="tonal">{{ error }}</v-alert>
    <template v-else-if="inbox">
      <div class="text-body-2 text-medium-emphasis mb-4">What needs you. Built overnight; your own changes show their status here once applied.</div>

      <inbox-section title="Grants researchers added that wait for a check" :count="waiting.length"
                     hint="A researcher says you funded them under a number we don't hold. Confirm it and it goes public; or say it isn't yours.">
        <div v-for="w in waiting" :key="w.curation_id || w.value" class="ib-row">
          <div class="flex-grow-1 min-w-0 text-body-2">
            <span class="mono">{{ w.parsed.number }}</span><span v-if="w.parsed.title"> · {{ w.parsed.title }}</span>
            <div class="text-caption text-medium-emphasis">
              Added by <router-link v-if="w.entity_id" :to="`/authors/${shortAuthorId(w.entity_id)}`">the researcher</router-link>
              · {{ formatRelativeDate(rowDate(w)) }}
            </div>
          </div>
          <template v-if="decided[w.value]"><v-chip size="small" variant="outlined" :color="decided[w.value] === 'add' ? 'success' : undefined">{{ decided[w.value] === 'add' ? 'Confirmed' : 'Marked not ours' }}</v-chip></template>
          <template v-else>
            <v-btn size="small" variant="flat" color="success" :loading="busy === w.value" @click="decide(w, 'add')">Confirm</v-btn>
            <v-btn size="small" variant="text" :loading="busy === w.value" @click="decide(w, 'remove')">Not ours</v-btn>
          </template>
        </div>
      </inbox-section>

      <inbox-section title="Other funders' claims on your grants" :count="(inbox.claims_by_others || []).length"
                     hint="Another funder says one of your grants is theirs. The latest claim wins; claim it back if they're wrong.">
        <div v-for="c in inbox.claims_by_others || []" :key="c.curation_id || c.entity_id" class="ib-row">
          <div class="flex-grow-1 min-w-0 text-body-2">
            <router-link :to="`/awards/${shortAwardId(c.entity_id)}`" class="mono">{{ c.funder_award_id || shortAwardId(c.entity_id) }}</router-link>
            claimed by <router-link v-if="c.value" :to="`/funders/${shortFunderId(c.value)}`">{{ c.by_funder || c.claimant_name || shortFunderId(c.value) }}</router-link>
            <span class="text-medium-emphasis"> · {{ formatRelativeDate(rowDate(c)) }}</span>
          </div>
          <v-btn size="small" variant="outlined" :loading="busy === c.entity_id" @click="claimBack(c)">Claim it back</v-btn>
        </div>
      </inbox-section>

      <div v-if="inbox.walden_exports_available === false" class="text-caption text-medium-emphasis mb-2">
        Suggested claims and unresolved numbers come from our nightly export, which hasn't run for you yet.
      </div>
      <inbox-section title="Suggested grants to claim" :count="suggestions.length"
                     hint="Grants filed under another funder, or numbers we couldn't resolve, that fit your formats or names.">
        <div v-for="s in suggestions" :key="s.award || s.number" class="ib-row">
          <div class="flex-grow-1 min-w-0 text-body-2">
            <router-link v-if="s.award" :to="`/awards/${shortAwardId(s.award)}`">{{ s.title || s.number }}</router-link>
            <span v-else class="mono">{{ s.number }}</span>
            <div class="text-caption text-medium-emphasis">
              <span v-if="s.award" class="mono">{{ s.number }} · </span>{{ s.award ? (s.currentFunder ? `now under ${s.currentFunderName || shortFunderId(s.currentFunder)}` : 'no funder yet') : `unresolved, in ${s.worksCount || 0} works` }}
              · {{ s.reason }}
            </div>
          </div>
          <v-btn v-if="s.award" size="small" variant="flat" color="primary" to="/settings/funder-grants?tab=claim">Review</v-btn>
        </div>
      </inbox-section>

      <inbox-section title="Unresolved grant numbers that mention you" :count="unresolved.length"
                     hint="Numbers in funding statements that name you but match none of your grants.">
        <div v-for="u in unresolved" :key="u.number" class="ib-row text-body-2">
          <span class="mono">{{ u.number }}</span>
          <span class="text-medium-emphasis">· in {{ u.works }} {{ u.works === 1 ? 'work' : 'works' }}</span>
          <router-link v-if="u.exampleWork" :to="`/works/${shortWorkId(u.exampleWork)}`">example</router-link>
        </div>
      </inbox-section>

      <inbox-section title="Links someone changed after you" :count="changedAfter.length"
                     hint="The latest change wins. If you disagree, change it back on the Links page; the researcher sees it too.">
        <div v-for="l in changedAfter" :key="l.key" class="ib-row text-body-2">
          <div class="flex-grow-1 min-w-0">
            {{ l.who }} {{ l.action === 'add' ? 'added' : 'removed' }} the link between
            <router-link :to="`/works/${shortWorkId(l.work)}`">{{ shortWorkId(l.work) }}</router-link>
            and
            <router-link :to="l.value.includes('/G') ? `/awards/${shortAwardId(l.value)}` : `/funders/${shortFunderId(l.value)}`" class="mono">{{ String(l.value).split('/').pop() }}</router-link>
            after you {{ l.action === 'add' ? 'removed it' : 'added it' }} · {{ formatRelativeDate(l.date) }}.
          </div>
        </div>
      </inbox-section>

      <inbox-section title="Your claims" :count="(inbox.your_claims || []).length">
        <div v-for="c in inbox.your_claims || []" :key="c.id || c.curation_id" class="ib-row text-body-2">
          <router-link :to="`/awards/${shortAwardId(c.entity_id)}`" class="mono">{{ shortAwardId(c.entity_id) }}</router-link>
          <span class="text-medium-emphasis">· {{ c.value === 'null' ? 'released' : 'claimed' }} · {{ c.status || 'pending' }} · {{ formatRelativeDate(rowDate(c)) }}</span>
        </div>
      </inbox-section>

      <inbox-section title="What happened to your changes" :count="receipts.length"
                     hint="The nightly run's receipt for each of your curations and uploads.">
        <div v-for="r in receipts" :key="r.key" class="ib-row text-body-2">
          <v-chip size="x-small" variant="tonal" :color="r.outcome === 'rejected' ? 'error' : (r.outcome === 'held_unchecked' ? 'warning' : 'success')">{{ r.outcome }}</v-chip>
          <span>{{ r.property ? r.property.replace(/_/g, ' ') : 'upload' }} on <span class="mono">{{ String(r.entityId || '').split('/').pop() }}</span></span>
          <span v-if="r.reason" class="text-medium-emphasis">· {{ r.reason }}</span>
          <span v-if="r.date" class="text-medium-emphasis">· {{ formatRelativeDate(r.date) }}</span>
        </div>
      </inbox-section>
    </template>
  </div>
</template>

<script setup>
// Funder view › Inbox (oxjob #3033): GET /funders/F/inbox. A funder confirms or rejects a researcher-reported grant by
// writing in the same slot as the researcher, {entity:'authors', entity_id:A, property:'reported_awards', value},
// add (confirm) or remove (not ours): the last curation wins (CONTRACT.md §3, note of 6 Dec).
import { ref, computed, watch, h, defineComponent } from 'vue';
import { useStore } from 'vuex';
import { getFunderInbox, postCuration, errorMessage } from '@/grantCuration/usersApi';
import { parseReportedAward } from '@/grantCuration/curationState';
import { suggestion, unresolvedNumber, rowDate, receipt } from '@/grantCuration/inboxItems';
import { shortAwardId, shortAuthorId, shortFunderId, shortWorkId } from '@/grantCuration/ids';
import { formatRelativeDate } from '@/composables/useCurationDescriptor';
import FunderSuggestions from '@/components/FunderView/FunderSuggestions.vue';

defineOptions({ name: 'InboxTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const store = useStore();
const F = computed(() => props.ctx.funderId.value);
const inbox = ref(null);
const loading = ref(true);
const error = ref('');
const busy = ref(null);
const decided = ref({});

const InboxSection = defineComponent({
  props: { title: String, count: Number, hint: String },
  setup(p, { slots }) {
    return () => h('div', { class: 'ib-section' }, [
      h('div', { class: 'ib-head' }, [h('span', { class: 'ib-title' }, p.title), h('span', { class: `ib-count${p.count ? ' on' : ''}` }, String(p.count || 0))]),
      p.hint ? h('div', { class: 'ib-hint' }, p.hint) : null,
      p.count ? slots.default?.() : h('div', { class: 'ib-empty' }, 'Nothing here.'),
    ]);
  },
});

const waiting = computed(() => (inbox.value?.reported_awards_waiting || []).map((w) => ({ ...w, parsed: parseReportedAward(w.value) || {} })));
const suggestions = computed(() => (inbox.value?.suggested_claims || []).map(suggestion));
const unresolved = computed(() => (inbox.value?.unresolved_numbers || []).map(unresolvedNumber));
// users-api lists the other person's change (the row), made after one of the org's own on the same link.
const changedAfter = computed(() => (inbox.value?.links_changed_after_you || []).map((r) => ({
  key: r.id || `${r.entity_id}-${r.value}`, work: r.work || r.entity_id, value: r.award || r.value || '', action: r.their_action || r.action,
  who: r.by === 'staff' ? 'OpenAlex staff' : (r.by_funder || (r.by === 'funder' ? 'Another funder' : 'A researcher')), date: rowDate(r),
})));
const receipts = computed(() => (inbox.value?.receipts || []).map((r, i) => ({ key: r.id || r.curation_id || i, ...receipt(r) })));

async function load() {
  loading.value = true;
  error.value = '';
  try {
    inbox.value = await getFunderInbox(F.value);
  } catch (e) {
    inbox.value = null;
    error.value = errorMessage(e, "Couldn't load the inbox.");
  } finally {
    loading.value = false;
  }
}

async function decide(w, action) {
  busy.value = w.value;
  try {
    await postCuration({ entity: 'authors', entity_id: w.entity_id, property: 'reported_awards', action, value: w.value });
    decided.value = { ...decided.value, [w.value]: action };
    store.commit('snackbar', action === 'add' ? 'Confirmed. It goes public the next night.' : "Marked as not yours. It won't go public.");
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    busy.value = null;
  }
}

async function claimBack(c) {
  busy.value = c.entity_id;
  try {
    await postCuration({ entity: 'awards', entity_id: c.entity_id, property: 'funder', action: 'replace', value: props.ctx.funderFull.value });
    store.commit('snackbar', 'Claimed back. Applies tonight.');
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    busy.value = null;
  }
}
watch(F, load, { immediate: true });
</script>

<style scoped>
.fv-tab :deep(.ib-section) { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; }
.fv-tab :deep(.ib-head) { display: flex; align-items: center; gap: 8px; }
.fv-tab :deep(.ib-title) { font-weight: 600; font-size: 14px; }
.fv-tab :deep(.ib-count) { font-size: 12px; background: #f0f0ee; border-radius: 10px; padding: 0 8px; color: #6b6b6b; }
.fv-tab :deep(.ib-count.on) { background: #fff4d6; color: #7a5c00; }
.fv-tab :deep(.ib-hint) { font-size: 12px; color: #6b6b6b; margin: 2px 0 6px; }
.fv-tab :deep(.ib-empty) { font-size: 13px; color: #8a8a8a; }
.ib-row { display: flex; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid #f3f3f3; flex-wrap: wrap; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.min-w-0 { min-width: 0; }
</style>
