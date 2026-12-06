<template>
  <div class="fv-tab">
    <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate size="24" width="2" color="grey" /></div>
    <v-alert v-else-if="error" type="info" variant="tonal">{{ error }}</v-alert>
    <template v-else-if="data">
      <div class="tiles mb-5">
        <stat-tile label="Awardees with an OpenAlex profile" :value="data.awardees" />
        <stat-tile label="Awardees who claimed their profile" :value="data.awardees_claimed" :sub="`${fmtPct(pct(data.awardees_claimed, data.awardees))} of awardees`" />
        <stat-tile label="Grants reviewed this year" :value="data.grants_reviewed_this_year" />
        <stat-tile label="Outputs confirmed by researchers" :value="data.confirmations" />
        <stat-tile label="Links researchers removed" :value="data.rejections" />
        <stat-tile label="Outputs researchers added" :value="data.additions" />
      </div>

      <div class="panel mb-5">
        <div class="panel-head">
          <span class="fv-h">By grant</span>
          <v-spacer />
          <csv-button :rows="byAward" :columns="AWARD_COLUMNS" :filename="`researcher-reporting-${F}.csv`" />
        </div>
        <div class="table-wrap">
          <table class="t">
            <thead><tr><th>Grant</th><th>Lead investigator</th><th>Profile claimed</th><th>Reviewed this year</th><th class="num">Confirmed</th><th class="num">Removed</th><th class="num">Added</th></tr></thead>
            <tbody>
              <tr v-for="b in byAward" :key="b.award">
                <td class="c-grant">
                  <router-link :to="`/awards/${shortAwardId(b.award)}`">{{ b.title || b.funder_award_id || shortAwardId(b.award) }}</router-link>
                  <div class="text-caption text-medium-emphasis mono">{{ b.funder_award_id }}</div>
                </td>
                <td>
                  <router-link v-if="b.author_id" :to="`/authors/${shortAuthorId(b.author_id)}`">{{ b.investigator_name || shortAuthorId(b.author_id) }}</router-link>
                  <span v-else>{{ b.investigator_name || '—' }}</span>
                </td>
                <td>{{ b.claimed ? 'Yes' : 'No' }}</td>
                <td>{{ b.reviewed_this_year ? 'Yes' : 'No' }}</td>
                <td class="num">{{ b.confirmations ?? 0 }}</td>
                <td class="num">{{ b.rejections ?? 0 }}</td>
                <td class="num">{{ b.additions ?? 0 }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="!byAward.length" class="pa-3 text-body-2 text-medium-emphasis">No grant has a researcher report yet.</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span class="fv-h">Who hasn't reported</span>
          <v-spacer />
          <csv-button :rows="data.not_reported || []" :columns="NOT_REPORTED_COLUMNS" :filename="`not-reported-${F}.csv`" />
          <v-btn size="small" variant="outlined" class="text-none ml-2" :loading="sending" @click="remind">
            {{ data.reminders_enabled ? 'Send reminders' : 'Who would get a reminder?' }}
          </v-btn>
          <v-btn v-if="!data.reminders_enabled" size="small" variant="flat" color="primary" prepend-icon="mdi-email-outline"
                 class="text-none ml-2" disabled>Send reminders (coming soon)</v-btn>
        </div>
        <div v-for="n in data.not_reported || []" :key="`${n.award}-${n.investigator_name}`" class="nr-row">
          <v-checkbox v-if="data.reminders_enabled" v-model="selected" :value="n" hide-details density="compact" class="flex-grow-0" />
          <div class="flex-grow-1 min-w-0 text-body-2">
            <router-link v-if="n.author_id" :to="`/authors/${shortAuthorId(n.author_id)}`">{{ n.investigator_name || shortAuthorId(n.author_id) }}</router-link>
            <span v-else>{{ n.investigator_name || 'An investigator' }}</span>
            <span class="text-medium-emphasis"> · <router-link :to="`/awards/${shortAwardId(n.award)}`" class="mono">{{ n.funder_award_id || shortAwardId(n.award) }}</router-link></span>
            <v-chip v-if="!n.author_id" size="x-small" variant="outlined" class="ml-1">no profile linked</v-chip>
          </div>
        </div>
        <div v-if="!(data.not_reported || []).length" class="text-body-2 text-medium-emphasis">Everyone has reported.</div>
        <v-alert v-if="reminderNote" type="info" variant="tonal" density="compact" class="mt-2">{{ reminderNote }}</v-alert>
      </div>
      <div class="text-caption text-medium-emphasis mt-2">
        Updated {{ updatedAt ? new Date(updatedAt).toLocaleString() : 'daily' }}<span v-if="data.complete === false">, from
        {{ (data.awards_read || 0).toLocaleString() }} of {{ (data.awards_total || 0).toLocaleString() }} grants so far</span>.
        Private to your organization.
      </div>
    </template>
  </div>
</template>

<script setup>
// Funder view › Researcher reporting (oxjob #3033), the Researchfish replacement's funder side:
// GET /funders/F/reporting (users-api, nightly). Reminders: the UI is here; sending stays off until users-api says
// reminders_enabled (REMINDERS_ENABLED=false until Kyle switches it on).
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import StatTile from '@/components/FunderView/StatTile.vue';
import CsvButton from '@/components/FunderView/CsvButton.vue';
import { getFunderReporting, sendReminders, errorMessage } from '@/grantCuration/usersApi';
import { pct, fmtPct } from '@/grantCuration/publicApi';
import { shortAwardId, shortAuthorId } from '@/grantCuration/ids';

defineOptions({ name: 'ReportingTab' });
const props = defineProps({ ctx: { type: Object, required: true } });
const store = useStore();
const F = computed(() => props.ctx.funderId.value);
const data = ref(null);
const loading = ref(true);
const error = ref('');
const selected = ref([]);
const sending = ref(false);
const byAward = computed(() => data.value?.by_award || []);
const updatedAt = computed(() => data.value?.generated_at || data.value?.computed_at || null);
const reminderNote = ref('');
const AWARD_COLUMNS = [
  { key: 'award', label: 'openalex_id' }, { key: 'funder_award_id', label: 'grant_number' }, { key: 'title', label: 'title' },
  { key: 'investigator_name', label: 'lead_investigator' }, { key: 'author_id', label: 'lead_author_id' }, { key: 'claimed', label: 'claimed' },
  { key: 'reviewed_this_year', label: 'reviewed_this_year' }, { key: 'confirmations', label: 'confirmed' }, { key: 'rejections', label: 'removed' },
  { key: 'additions', label: 'added' },
];
const NOT_REPORTED_COLUMNS = [
  { key: 'investigator_name', label: 'investigator' }, { key: 'author_id', label: 'author_id' }, { key: 'award', label: 'award_id' },
  { key: 'funder_award_id', label: 'grant_number' },
];

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await getFunderReporting(F.value);
  } catch (e) {
    data.value = null;
    error.value = e?.response?.status === 404
      ? "Researcher reporting isn't ready for this funder yet. It's built overnight from your grants' investigators."
      : errorMessage(e, "Couldn't load researcher reporting.");
  } finally {
    loading.value = false;
  }
}
// POST /funders/F/reminders {awards?}: while sending is off, users-api answers with who they would go to.
async function remind() {
  sending.value = true;
  try {
    const body = selected.value.length ? { awards: [...new Set(selected.value.map((n) => n.award))] } : {};
    const r = await sendReminders(F.value, body);
    reminderNote.value = r?.enabled === false
      ? `${r.count} ${r.count === 1 ? 'awardee has' : 'awardees have'} an OpenAlex account and would get a reminder. Sending is off for now.`
      : 'Reminders sent.';
    selected.value = [];
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    sending.value = false;
  }
}
watch(F, load, { immediate: true });
</script>

<style scoped>
.fv-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #5c5c5c; line-height: 1.4; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.panel { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; min-width: 0; }
.panel-head { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-bottom: 6px; }
.table-wrap { overflow-x: auto; }
.t { width: 100%; border-collapse: collapse; font-size: 13px; }
.t th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #6b6b6b; padding: 6px 8px; border-bottom: 1px solid #eee; white-space: nowrap; }
.t td { padding: 6px 8px; border-bottom: 1px solid #f3f3f3; vertical-align: top; }
.t .num { text-align: right; }
.c-grant { min-width: 220px; }
.nr-row { display: flex; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid #f3f3f3; }
.mono { font-family: 'SF Mono', Monaco, monospace; }
.min-w-0 { min-width: 0; }
</style>
