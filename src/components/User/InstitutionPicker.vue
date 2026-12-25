<template>
  <div>
    <form v-if="typing" @submit.prevent="submitTyped">
      <v-text-field
        v-model="typed"
        variant="outlined"
        density="comfortable"
        name="institution-name"
        :label="copy.notListedLabel"
        maxlength="200"
        autofocus
        hide-details
      />
      <v-btn type="submit" block size="large" color="primary" variant="flat" rounded="lg" class="mt-4"
             :disabled="!typed.trim()" :loading="saving">
        {{ saveLabel }}
      </v-btn>
      <v-btn block variant="text" rounded="lg" class="mt-2" :disabled="saving" @click="typing = false">{{ copy.back }}</v-btn>
    </form>

    <template v-else>
      <v-autocomplete
        v-model="picked"
        v-model:search="searchText"
        :items="items"
        item-title="name"
        item-value="id"
        return-object
        no-filter
        variant="outlined"
        density="comfortable"
        :label="copy.searchLabel"
        :loading="searching"
        hide-no-data
        prepend-inner-icon="mdi-magnify"
        menu-icon=""
        name="institution-search-nofill"
        autocomplete="off"
        hide-details
        autofocus
      >
        <template #item="{ item, props: row }">
          <v-list-item v-bind="row" :title="item.raw.name" :subtitle="item.raw.place" />
        </template>
      </v-autocomplete>
      <p v-if="notice" class="text-body-2 text-medium-emphasis mt-2 mb-0" role="status">{{ notice }}</p>
      <v-btn block size="large" color="primary" variant="flat" rounded="lg" class="mt-4"
             :disabled="!picked" :loading="saving && !!picked" @click="submitPicked">
        {{ saveLabel }}
      </v-btn>
      <div class="d-flex flex-column mt-4">
        <v-btn variant="text" rounded="lg" :disabled="saving" @click="startTyping">{{ copy.notListed }}</v-btn>
        <v-btn variant="text" rounded="lg" :disabled="saving" @click="$emit('answer', { answer: 'none' })">{{ copy.none }}</v-btn>
      </div>
    </template>
  </div>
</template>

<script setup>
// Pick an institution, type one we don't list, or say there is none (oxjob #4031). Emits the body of
// PUT /users/me/institution; the parent saves it.
import { ref, watch, onBeforeUnmount } from 'vue';
import { copy, searchInstitutions } from './institutionAnswer.js';

defineOptions({ name: 'InstitutionPicker' });
defineProps({ saving: { type: Boolean, default: false }, saveLabel: { type: String, default: copy.save } });
const emit = defineEmits(['answer']);

const picked = ref(null);
const searchText = ref('');
const items = ref([]);
const searching = ref(false);
const notice = ref('');  // no match, or the search is down
const typing = ref(false);
const typed = ref('');

let timer = null;
let newest = 0;
let lastText = '';
watch(searchText, (text) => {
  clearTimeout(timer);
  // Vuetify writes the picked name into the search box: not a new search. Other text means the pick no longer holds.
  if (picked.value && text === picked.value.name) return;
  if (picked.value && text) picked.value = null;
  const mine = ++newest;
  // Leaving the box clears it. Keep the last text for "My institution isn't listed", and keep the notice:
  // if it went, the buttons would move up from under the click.
  if (text?.trim()) {
    lastText = text.trim();
    notice.value = '';
  }
  if (!text || text.trim().length < 2) {
    items.value = [];
    searching.value = false;
    return;
  }
  searching.value = true;
  timer = setTimeout(async () => {
    let rows = [];
    let words = copy.noMatch;
    try {
      rows = await searchInstitutions(text);
    } catch {
      words = copy.searchDown;
    }
    if (mine !== newest) return;
    items.value = rows;
    searching.value = false;
    notice.value = rows.length ? '' : words;
  }, 200);
});
onBeforeUnmount(() => { clearTimeout(timer); newest++; });

function startTyping() {
  typed.value = picked.value ? '' : lastText;
  typing.value = true;
}
function submitPicked() {
  if (picked.value) emit('answer', { answer: 'institution', id: picked.value.id });
}
function submitTyped() {
  if (typed.value.trim()) emit('answer', { answer: 'not_listed', name: typed.value.trim() });
}
</script>
