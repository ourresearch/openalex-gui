<template>
  <div>
    <h1 class="text-h5 font-weight-bold mb-2">Your library</h1>
    <p class="text-body-2 text-grey-darken-1 mb-6">
      Tell us your library, and journal articles show a "Read through your library" button that takes you to the
      paper through your library's access: straight to the PDF when your library has it, else your library's other
      ways in, like interlibrary loan.
    </p>

    <SettingsSection title="Library">
      <!-- The description slot, not the prop: SettingsRow renders the prop as HTML, and this text holds the
           organization's name. -->
      <SettingsRow :label="library ? library.name : 'No library chosen'">
        <template #description>{{ currentDescription }}</template>
      </SettingsRow>
    </SettingsSection>

    <SettingsSection :title="library ? 'Change your library' : 'Choose your library'">
      <div class="pa-4">
        <LibkeyPicker
          :current-id="ownLibraryId"
          :autofocus="false"
          :show-not-listed="false"
          :allow-clear="!!ownLibraryId"
          clear-label="my choice"
          :saving="saving"
          @select="choose"
          @clear="clear"
        />
      </div>
    </SettingsSection>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import SettingsSection from '@/components/Settings/SettingsSection.vue';
import SettingsRow from '@/components/Settings/SettingsRow.vue';
import LibkeyPicker from '@/components/Libkey/LibkeyPicker.vue';

defineOptions({ name: 'SettingsLibrary' });

useHead({ title: 'Your library' });

const store = useStore();
const saving = ref(false);

const library = computed(() => store.state.user.libkeyLibrary);
const ownLibraryId = computed(() => store.state.user.libkeyOwnLibraryId);
const organizationName = computed(() => store.state.user.organizationName);

const currentDescription = computed(() => {
  if (!library.value) return 'Papers show no library button until you choose one.';
  if (library.value.source === 'organization') {
    return `Set for you by ${organizationName.value || 'your organization'}. Choosing your own replaces it.`;
  }
  return 'Your choice, saved on your account.';
});

async function choose(chosen) {
  saving.value = true;
  try {
    await store.dispatch('libkey/chooseLibrary', chosen);
    store.commit('snackbar', `Papers now open through ${chosen.name}.`);
  } catch (e) {
    store.commit('snackbar', e?.response?.data?.message || "Sorry, that didn't save. Please try again.");
  } finally {
    saving.value = false;
  }
}

async function clear() {
  saving.value = true;
  try {
    await store.dispatch('libkey/clearLibrary');
    store.commit('snackbar', 'Library removed.');
  } catch {
    store.commit('snackbar', "Sorry, that didn't save. Please try again.");
  } finally {
    saving.value = false;
  }
}
</script>
