<template>
  <div class="libkey-picker">
    <v-text-field
      v-model="query"
      :autofocus="autofocus"
      variant="outlined"
      density="comfortable"
      prepend-inner-icon="mdi-magnify"
      placeholder="Search for your library or university"
      hide-details
      clearable
      :disabled="!!librariesError"
      aria-label="Search for your library"
    />

    <div v-if="librariesLoading" class="d-flex align-center text-body-2 text-medium-emphasis py-4">
      <v-progress-circular indeterminate size="18" width="2" class="mr-2" />
      Loading libraries…
    </div>
    <v-alert v-else-if="librariesError" type="warning" variant="tonal" density="compact" class="mt-3">
      {{ librariesError }}
    </v-alert>
    <template v-else-if="libraries">
      <v-list class="libkey-picker-list mt-2" density="compact" role="listbox" aria-label="Libraries">
        <v-list-item
          v-for="library in matches"
          :key="library.id"
          :active="library.id === currentId"
          :title="library.name"
          role="option"
          :aria-selected="library.id === currentId"
          :disabled="saving"
          @click="emit('select', { id: library.id, name: library.name })"
        >
          <template #append>
            <v-icon v-if="library.id === currentId" size="small" color="primary">mdi-check</v-icon>
          </template>
        </v-list-item>
        <v-list-item v-if="!matches.length" disabled title="No library matches that." />
      </v-list>
      <div class="text-caption text-medium-emphasis mt-1">
        {{ countLabel }}
      </div>
    </template>

    <div class="d-flex flex-wrap align-center mt-3 ga-2">
      <v-btn v-if="showNotListed" variant="text" size="small" class="px-1" @click="emit('not-listed')">
        My library isn't listed
      </v-btn>
      <v-btn v-if="currentId && allowClear" variant="text" size="small" class="px-1" @click="emit('clear')">
        Remove {{ clearLabel }}
      </v-btn>
    </div>

    <p class="text-caption text-medium-emphasis mt-3 mb-0">
      The library button opens LibKey, a service from Third Iron that finds your library's way in to the paper. It
      sends you to LibKey and your library's sign-in.
    </p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useStore } from 'vuex';
import { matchLibraries } from '@/libkey';

defineOptions({ name: 'LibkeyPicker' });

defineProps({
  currentId: { type: Number, default: null },
  autofocus: { type: Boolean, default: true },
  showNotListed: { type: Boolean, default: true },
  allowClear: { type: Boolean, default: true },
  clearLabel: { type: String, default: 'my library' },
  saving: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'not-listed', 'clear']);

const store = useStore();
const query = ref('');

const libraries = computed(() => store.state.libkey.libraries);
const librariesLoading = computed(() => store.state.libkey.librariesLoading);
const librariesError = computed(() => store.state.libkey.librariesError);

const MAX_SHOWN = 50;
const matches = computed(() => matchLibraries(libraries.value || [], query.value || '', MAX_SHOWN));
const countLabel = computed(() => {
  const total = (libraries.value || []).length.toLocaleString();
  if (!query.value) return `${total} libraries use LibKey. Type to find yours.`;
  return matches.value.length >= MAX_SHOWN ? `Showing the first ${MAX_SHOWN}. Type more to narrow it down.` : '';
});

onMounted(() => store.dispatch('libkey/loadLibraries'));
</script>

<style scoped>
.libkey-picker-list {
  max-height: 320px;
  overflow-y: auto;
  border: 1px solid #E5E5E5;
  border-radius: 8px;
}
</style>
