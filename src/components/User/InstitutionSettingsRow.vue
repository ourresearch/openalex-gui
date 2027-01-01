<template>
  <SettingsRow v-if="state" label="Institution" :description="settingsNote(state.answer)">
    <span v-if="shown" class="text-body-2 mr-2">{{ shown }}</span>
    <v-btn v-if="!store.state.user.impersonatingUserId" variant="text" class="settings-action" @click="failed = false; open = true">{{ state.answer ? 'Change' : 'Add' }}</v-btn>
    <v-dialog v-model="open" max-width="440">
      <v-card rounded="xl" class="pa-6">
        <h2 class="text-h6 font-weight-medium mb-1">{{ copy.ask }}</h2>
        <p class="text-caption text-medium-emphasis mb-4">{{ copy.why }}</p>
        <v-alert v-if="failed" type="warning" variant="tonal" density="compact" class="mb-4">{{ copy.tryAgain }}</v-alert>
        <InstitutionPicker v-if="open" :saving="saving" save-label="Save" @answer="save" />
      </v-card>
    </v-dialog>
  </SettingsRow>
</template>

<script setup>
// Settings > General: the institution a person told us they're with (oxjob #4031), to see and change.
import { ref, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import SettingsRow from '@/components/Settings/SettingsRow.vue';
import InstitutionPicker from '@/components/User/InstitutionPicker.vue';
import { copy, settingsNote, answerToShow } from './institutionAnswer.js';

defineOptions({ name: 'InstitutionSettingsRow' });

const store = useStore();
const state = ref(null);  // null until loaded: no row if users-api can't answer
const open = ref(false);
const saving = ref(false);
const failed = ref(false);

const shown = computed(() => {
  const a = state.value?.answer;
  if (!a) return '';
  return a.answer === 'none' ? copy.noneShort : (a.name || a.id || '');
});

onMounted(async () => {
  try {
    state.value = await store.dispatch('user/fetchInstitutionAnswer');
  } catch (e) {
    console.error('Loading the institution failed:', e?.message);
  }
});

async function save(body) {
  saving.value = true;
  failed.value = false;
  try {
    state.value = await store.dispatch('user/saveInstitutionAnswer', answerToShow(body));
    open.value = false;
  } catch (e) {
    console.error('Saving the institution failed:', e?.message);
    failed.value = true;
  } finally {
    saving.value = false;
  }
}
</script>
