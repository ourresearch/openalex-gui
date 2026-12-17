<template>
  <!-- LibKey (oxjob #3635): rendered only in the browser, after mount, so the server HTML (always signed out) and
       hydration agree. -->
  <span v-if="mounted && enabled && eligible" class="libkey-button d-inline-flex align-center">
    <template v-if="library">
      <v-btn
        rounded
        variant="flat"
        color="primary"
        :href="href"
        target="_blank"
        rel="noopener"
        class="libkey-read-btn"
        :title="`Read through ${library.name}, with LibKey`"
      >
        <v-icon start>mdi-library</v-icon>
        <span class="libkey-read-label">Read through {{ library.name }}</span>
        <v-icon size="small" class="ml-1">mdi-open-in-new</v-icon>
      </v-btn>
      <v-btn
        icon
        variant="text"
        size="small"
        class="ml-1"
        aria-label="Change your library"
        title="Change your library"
        @click="openPicker"
      >
        <v-icon size="small">mdi-pencil-outline</v-icon>
      </v-btn>
    </template>
    <a
      v-else-if="!notListed"
      href="#"
      class="libkey-prompt text-body-2"
      @click.prevent="openPicker"
    >Read through your library?</a>

    <v-dialog v-model="pickerOpen" max-width="520">
      <v-card rounded="lg">
        <v-card-title class="d-flex align-center pt-5 px-6">
          Your library
          <v-spacer />
          <v-btn icon variant="text" size="small" aria-label="Close" @click="pickerOpen = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text class="px-6 pb-6">
          <p class="text-body-2 mb-4">
            Pick your library, and papers show a button that takes you to them through your library's access.
            <template v-if="!signedIn">This browser remembers your choice.</template>
          </p>
          <LibkeyPicker
            :current-id="library?.id ?? null"
            :saving="saving"
            :allow-clear="canClear"
            @select="choose"
            @not-listed="notListedClicked"
            @clear="clear"
          />
        </v-card-text>
      </v-card>
    </v-dialog>
  </span>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { isLibkeyWork, libkeyUrl } from '@/libkey';
import LibkeyPicker from '@/components/Libkey/LibkeyPicker.vue';

defineOptions({ name: 'LibkeyButton' });

const props = defineProps({
  work: Object,
});

const store = useStore();
const mounted = ref(false);
const saving = ref(false);
const pickerOpen = ref(false);

const enabled = computed(() => store.getters['libkey/enabled']);
const library = computed(() => store.getters['libkey/library']);
const signedIn = computed(() => store.getters['libkey/signedIn']);
const notListed = computed(() => store.state.libkey.notListed);
const eligible = computed(() => isLibkeyWork(props.work));
// Only a library the reader chose (on their account, or in this browser) can be removed here; their organization's
// stays until they choose their own.
const canClear = computed(() => !!store.state.user.libkeyOwnLibraryId || !!store.state.libkey.browserLibrary);
const href = computed(() => libkeyUrl(library.value?.id, props.work?.doi));

function openPicker() {
  pickerOpen.value = true;
}

async function choose(chosen) {
  saving.value = true;
  try {
    await store.dispatch('libkey/chooseLibrary', chosen);
    pickerOpen.value = false;
    store.commit('snackbar', `Papers now open through ${chosen.name}.`);
  } catch {
    store.commit('snackbar', "Sorry, that didn't save. Please try again.");
  } finally {
    saving.value = false;
  }
}

async function clear() {
  saving.value = true;
  try {
    await store.dispatch('libkey/clearLibrary');
    pickerOpen.value = false;
  } catch {
    store.commit('snackbar', "Sorry, that didn't save. Please try again.");
  } finally {
    saving.value = false;
  }
}

function notListedClicked() {
  store.dispatch('libkey/markNotListed');
  pickerOpen.value = false;
}

// Only a work that can get a button asks anything (moving between works in the app reuses this component).
function initIfEligible() {
  if (mounted.value && eligible.value) store.dispatch('libkey/init');
}

onMounted(() => {
  mounted.value = true;
  initIfEligible();
});
watch(eligible, initIfEligible);
// Signing in or out changes whose library it is: start over.
watch(() => store.state.user.id, () => {
  store.commit('libkey/reset');
  initIfEligible();
});
</script>

<style scoped>
.libkey-read-label {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.libkey-prompt {
  color: inherit;
  opacity: 0.75;
}
.libkey-prompt:hover {
  opacity: 1;
}
</style>
