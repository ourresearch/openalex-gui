<template>
  <v-form class="facts-editor" @submit.prevent="save">
    <div class="facts-grid">
      <v-text-field v-model="form.title" label="Title" variant="outlined" density="compact" hide-details="auto"
                    class="span-2" :rules="[maxLen(500)]" />
      <v-textarea v-model="form.description" label="Description" variant="outlined" density="compact" rows="2" auto-grow
                  hide-details="auto" class="span-2" :rules="[maxLen(5000)]" />
      <v-text-field v-model="form.amount" label="Amount" variant="outlined" density="compact" hide-details="auto"
                    inputmode="decimal" :rules="[amountRule]" />
      <v-text-field v-model="form.currency" label="Currency (ISO code)" variant="outlined" density="compact"
                    hide-details="auto" placeholder="e.g. EUR" :rules="[currencyRule]" @blur="form.currency = (form.currency || '').toUpperCase()" />
      <v-text-field v-model="form.start_date" label="Start date" type="date" variant="outlined" density="compact" hide-details="auto"
                    :rules="[dateRule]" />
      <v-text-field v-model="form.end_date" label="End date" type="date" variant="outlined" density="compact" hide-details="auto"
                    :rules="[dateRule, endAfterStart]" />
      <v-text-field v-model="form.funder_scheme" label="Scheme or programme" variant="outlined" density="compact"
                    hide-details="auto" :rules="[maxLen(300)]" />
      <v-combobox v-model="form.funding_type" :items="FUNDING_TYPES" label="Funding type" variant="outlined" density="compact"
                  hide-details="auto" />
      <template v-if="allowLead">
        <v-text-field v-model="form.lead_given" label="Lead investigator: given name" variant="outlined" density="compact" hide-details />
        <v-text-field v-model="form.lead_family" label="Lead investigator: family name" variant="outlined" density="compact" hide-details />
        <v-text-field v-model="form.lead_orcid" label="Lead investigator: ORCID" variant="outlined" density="compact" hide-details="auto"
                      placeholder="0000-0000-0000-0000" :rules="[orcidRule]" />
        <v-text-field v-model="form.lead_author" label="…or their OpenAlex author ID" variant="outlined" density="compact"
                      hide-details="auto" placeholder="A123…" :rules="[authorRule]" />
      </template>
    </div>
    <div class="text-caption text-medium-emphasis mt-2">
      Each changed field is saved as its own edit. The latest edit wins, whoever made it, and it goes live in 1–2 days.
    </div>
    <div class="d-flex ga-2 mt-3">
      <v-btn type="submit" variant="flat" color="primary" :loading="saving" :disabled="!changed.length">
        Save {{ changed.length ? `${changed.length} ${changed.length === 1 ? 'change' : 'changes'}` : '' }}
      </v-btn>
      <v-btn variant="text" @click="$emit('cancel')">Cancel</v-btn>
    </div>
  </v-form>
</template>

<script setup>
// Edit a grant's facts (oxjob #3033): one users-api curation per changed field,
// {entity:'awards', entity_id:G, property, action:'replace', value}. Investigators edit their own grants; a funder
// curator edits their funder's grants and may also set the lead investigator.
import { reactive, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { postCurations, errorMessage } from '@/grantCuration/usersApi';
import { fullId, shortAwardId, shortAuthorId } from '@/grantCuration/ids';

defineOptions({ name: 'GrantFactsEditor' });
const props = defineProps({
  award: { type: Object, required: true },
  // {property: value} already on their way, so the form starts from what the person last saved.
  pending: { type: Object, default: () => ({}) },
  allowLead: { type: Boolean, default: false },
});
const emit = defineEmits(['saved', 'cancel']);
const store = useStore();

const FUNDING_TYPES = ['research', 'fellowship', 'infrastructure', 'training', 'salary', 'equipment', 'conference', 'other'];
const FIELDS = ['title', 'description', 'amount', 'currency', 'start_date', 'end_date', 'funder_scheme', 'funding_type'];

const current = (field) => {
  if (field in props.pending) return props.pending[field] ?? '';
  const a = props.award;
  if (field === 'title') return a.display_name || '';
  const v = a[field];
  return v === null || v === undefined ? '' : String(v);
};

const form = reactive({});
function reset() {
  FIELDS.forEach((f) => { form[f] = current(f); });
  const li = props.award.lead_investigator || {};
  form.lead_given = li.given_name || '';
  form.lead_family = li.family_name || '';
  form.lead_orcid = String(li.orcid || '').replace(/^https?:\/\/orcid\.org\//, '');
  form.lead_author = shortAuthorId(li.author?.id);
}
watch(() => [props.award?.id, props.pending], reset, { immediate: true });

const maxLen = (n) => (v) => !v || String(v).length <= n || `At most ${n} characters.`;
const amountRule = (v) => !v || (/^\d+(\.\d+)?$/.test(String(v).replace(/,/g, '')) && +String(v).replace(/,/g, '') >= 0) || 'A number, 0 or more.';
const currencyRule = (v) => !v || /^[A-Za-z]{3}$/.test(v) || 'A three-letter ISO 4217 code, e.g. USD.';
const dateRule = (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v) || 'A date, YYYY-MM-DD.';
const endAfterStart = (v) => !v || !form.start_date || v >= form.start_date || 'Ends before it starts.';
const orcidRule = (v) => !v || /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(v) || 'An ORCID iD, 0000-0000-0000-0000.';
const authorRule = (v) => !v || /^A\d+$/i.test(String(v).trim()) || 'An author ID like A123.';

const valid = computed(() => [
  amountRule(form.amount), currencyRule(form.currency), dateRule(form.start_date), dateRule(form.end_date),
  endAfterStart(form.end_date), orcidRule(form.lead_orcid), authorRule(form.lead_author),
].every((r) => r === true));

function leadValue() {
  if (form.lead_author) return fullId(String(form.lead_author).trim().toUpperCase());
  return JSON.stringify({ given_name: form.lead_given.trim(), family_name: form.lead_family.trim(), orcid: form.lead_orcid.trim() || null });
}

const changed = computed(() => {
  const out = [];
  FIELDS.forEach((f) => {
    let v = String(form[f] ?? '').trim();
    if (f === 'amount') v = v.replace(/,/g, '');
    if (f === 'currency') v = v.toUpperCase();
    if (v !== String(current(f)).trim()) out.push({ property: f, value: v });
  });
  if (props.allowLead) {
    const li = props.award.lead_investigator || {};
    const was = [li.given_name || '', li.family_name || '', String(li.orcid || '').replace(/^https?:\/\/orcid\.org\//, ''), shortAuthorId(li.author?.id)];
    const now = [form.lead_given, form.lead_family, form.lead_orcid, String(form.lead_author || '').toUpperCase()].map((x) => String(x || '').trim());
    if (was.join('|') !== now.join('|')) out.push({ property: 'lead_investigator', value: leadValue() });
  }
  return out;
});

const state = reactive({ saving: false });
const saving = computed(() => state.saving);

async function save() {
  if (!valid.value || !changed.value.length) return;
  state.saving = true;
  try {
    const items = changed.value.map((c) => ({
      entity: 'awards', entity_id: fullId(shortAwardId(props.award.id)), property: c.property, action: 'replace',
      value: c.property === 'amount' && c.value !== '' ? Number(c.value) : c.value,
    }));
    const { rows, errors } = await postCurations(items);
    if (errors.length) {
      store.commit('snackbar', errors[0].error || "Some changes weren't saved.");
    } else {
      store.commit('snackbar', `Saved ${rows.length} ${rows.length === 1 ? 'change' : 'changes'}. Live in 1–2 days.`);
    }
    emit('saved', rows);
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    state.saving = false;
  }
}
</script>

<style scoped>
.facts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.span-2 { grid-column: span 2; }
@media (max-width: 600px) {
  .facts-grid { grid-template-columns: 1fr; }
  .span-2 { grid-column: span 1; }
}
</style>
