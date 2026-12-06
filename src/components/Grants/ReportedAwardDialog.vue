<template>
  <v-dialog :model-value="modelValue" max-width="520" @update:model-value="$emit('update:modelValue', $event)">
    <v-card class="pa-2">
      <v-card-title class="text-subtitle-1 font-weight-bold">Add a grant OpenAlex doesn't hold</v-card-title>
      <v-card-text class="text-body-2">
        <p class="mb-3">
          Pick the funder and type the grant number exactly as your funder writes it. It shows on your profile here right
          away; it goes public once we can check it.
        </p>
        <funder-autocomplete v-model="funder" label="Funder" class="mb-3" />
        <v-text-field v-model="number" label="Grant number" variant="outlined" density="compact" hide-details="auto"
                      class="mb-3" :rules="[(v) => !!String(v || '').trim() || 'Required']" />
        <v-text-field v-model="title" label="Grant title (optional)" variant="outlined" density="compact" hide-details />
        <check-rules class="mt-4" :funder-name="funder?.display_name" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="$emit('update:modelValue', false)">Cancel</v-btn>
        <v-btn variant="flat" color="primary" :disabled="!funder || !number.trim()" :loading="saving" @click="submit">Add grant</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
// A researcher adds a grant OpenAlex doesn't hold (oxjob #3033): {entity:'authors', entity_id:A,
// property:'reported_awards', action:'add', value:'{"funder":F,"number":…,"title":…}'}. walden serves it once a check
// passes (CONTRACT.md §6).
import { ref, watch } from 'vue';
import { useStore } from 'vuex';
import FunderAutocomplete from '@/components/Grants/FunderAutocomplete.vue';
import { postCuration, errorMessage } from '@/grantCuration/usersApi';
import { reportedAwardValue } from '@/grantCuration/curationState';
import { fullId, shortFunderId, shortAuthorId } from '@/grantCuration/ids';
import CheckRules from '@/components/Grants/CheckRules.vue';

defineOptions({ name: 'ReportedAwardDialog' });
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  initialNumber: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue', 'added']);
const store = useStore();

const funder = ref(null);
const number = ref('');
const title = ref('');
const saving = ref(false);
watch(() => props.modelValue, (open) => {
  if (open) { number.value = props.initialNumber || ''; title.value = ''; funder.value = null; }
});

async function submit() {
  const author = shortAuthorId(store.getters['user/userAuthorId']);
  if (!author || !funder.value) return;
  saving.value = true;
  try {
    const value = reportedAwardValue({ funder: fullId(shortFunderId(funder.value.id)), number: number.value, title: title.value });
    const row = await postCuration({ entity: 'authors', entity_id: fullId(author), property: 'reported_awards', action: 'add', value });
    store.commit('snackbar', 'Added. It shows here now, and goes public once checked.');
    emit('added', { row, funder: funder.value });
    emit('update:modelValue', false);
  } catch (e) {
    store.commit('snackbar', errorMessage(e));
  } finally {
    saving.value = false;
  }
}
</script>
