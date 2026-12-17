<template>
  <!-- The organization's library (oxjob #3635): its members' library button uses it unless they choose their own. -->
  <SettingsSection title="Your members' library">
    <SettingsRow :label="currentName || 'No library set'">
      <template #description>
        Your members get a "Read through your library" button on journal articles, through this library's access,
        unless they choose their own library.
      </template>
      <v-btn v-if="!editing" variant="outlined" size="small" @click="editing = true">
        {{ libraryId ? 'Change' : 'Choose' }}
      </v-btn>
    </SettingsRow>
    <div v-if="editing" class="pa-4">
      <LibkeyPicker
        :current-id="libraryId"
        :show-not-listed="false"
        :allow-clear="!!libraryId"
        clear-label="the organization's library"
        :saving="saving"
        @select="save"
        @clear="save(null)"
      />
      <v-btn variant="text" size="small" class="mt-2 px-1" @click="editing = false">Cancel</v-btn>
    </div>
  </SettingsSection>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useStore } from 'vuex';
import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import SettingsSection from '@/components/Settings/SettingsSection.vue';
import SettingsRow from '@/components/Settings/SettingsRow.vue';
import LibkeyPicker from '@/components/Libkey/LibkeyPicker.vue';

defineOptions({ name: 'OrgLibkeySection' });

const props = defineProps({
  organization: { type: Object, required: true },
});
const emit = defineEmits(['updated']);

const store = useStore();
const editing = ref(false);
const saving = ref(false);

const libraryId = computed(() => props.organization.libkey_library_id || null);
const currentName = computed(() => {
  if (!libraryId.value) return '';
  const found = (store.state.libkey.libraries || []).find((l) => l.id === libraryId.value);
  return found ? found.name : `LibKey library ${libraryId.value}`;
});

async function save(library) {
  saving.value = true;
  try {
    await axios.patch(`${urlBase.userApi}/organizations/${props.organization.id}`,
      { libkey_library_id: library ? library.id : null }, axiosConfig({ userAuth: true }));
    editing.value = false;
    emit('updated');
    // A member's own /users/me carries the org's library: refresh ours, in case we use it too.
    store.dispatch('user/fetchUser');
    store.commit('snackbar', library ? `Members' library set to ${library.name}.` : "Members' library removed.");
  } catch (e) {
    store.commit('snackbar', e?.response?.data?.message || "Sorry, that didn't save. Please try again.");
  } finally {
    saving.value = false;
  }
}

// The list (about 0.4 MB) loads only to name a library already set; the picker loads it when opened.
onMounted(() => { if (libraryId.value) store.dispatch('libkey/loadLibraries'); });
</script>
