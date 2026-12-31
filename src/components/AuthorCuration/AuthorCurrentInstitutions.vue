<template>
  <div
    v-if="rows.length || mayAdd"
    ref="line"
    class="current-institutions d-flex flex-wrap align-center mb-2"
    :class="{ 'ci-looking': looking && !rows.length }"
    :role="ask ? 'group' : undefined"
    :aria-labelledby="ask ? askId : undefined"
  >
    <span v-if="rows.length" class="font-weight-bold mr-1">{{ rows.length > 1 ? 'Current institutions' : 'Current institution' }}:</span>
    <span v-for="(row, i) in rows" :key="row.id" class="ci-row mr-1">
      <span>
        <router-link
          :to="filters.entityZoomLink(row.id)"
          :class="{ 'ci-removing': row.pending === 'remove' }"
        >{{ row.name }}</router-link><template v-if="!row.pending && !mayRemove(row) && i + 1 < rows.length">,</template>
      </span>
      <template v-if="row.pending">
        <v-chip size="x-small" variant="outlined" color="primary" class="ml-1">
          {{ row.pending === 'add' ? 'pending' : 'removal pending' }}
        </v-chip>
        <v-btn
          variant="text"
          size="x-small"
          :loading="busy === row.id"
          :aria-label="`Cancel ${row.pending === 'add' ? 'adding' : 'removing'} ${row.name}`"
          @click="undo(row)"
        >Cancel</v-btn>
      </template>
      <v-btn
        v-else-if="mayRemove(row)"
        variant="text"
        size="x-small"
        icon
        :loading="busy === row.id"
        :aria-label="`Remove ${row.name}`"
        :title="`Remove ${row.name}`"
        @click="remove(row)"
      >
        <v-icon size="16">mdi-trash-can-outline</v-icon>
      </v-btn>
    </span>

    <!-- A Member's curator says who works at their own institution, nothing else: no search. -->
    <template v-if="mode === 'organization'">
      <v-btn
        v-for="choice in choices"
        :key="choice.id"
        variant="outlined"
        size="small"
        prepend-icon="mdi-plus"
        class="ci-add"
        :loading="busy === choice.id"
        @click="add(choice)"
      >Add {{ choice.name }}</v-btn>
    </template>

    <!-- The owner, with none set: ask about the institution on their account. Only a tap saves it. -->
    <span v-if="ask" :id="askId" class="mr-2">Do you work at {{ ask.name }} now?</span>
    <span v-if="mode !== 'organization' && mayAdd" class="ci-row">
      <v-btn v-if="ask" variant="outlined" size="small" class="mr-1" :loading="busy === ask.id" @click="sayYes">Yes</v-btn>
      <!-- Focus by hand once the card is open: the field's own autofocus sometimes loses to the menu's. -->
      <v-menu
        v-model="menuOpen"
        :close-on-content-click="false"
        location="bottom start"
        @after-enter="searchBox?.focus()"
      >
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            :variant="rows.length || ask ? 'text' : 'outlined'"
            size="small"
            :prepend-icon="ask ? undefined : 'mdi-plus'"
          >{{ ask ? 'Somewhere else' : rows.length ? 'Add another' : question }}</v-btn>
        </template>

        <v-card min-width="320" max-width="420" rounded>
          <v-card-title class="text-body-1 font-weight-bold">
            {{ rows.length ? 'Add another current institution' : question }}
          </v-card-title>
          <v-card-text class="pt-2">
            <v-autocomplete
              ref="searchBox"
              v-model="picked"
              v-model:search="searchText"
              :items="found"
              item-title="name"
              item-value="id"
              return-object
              no-filter
              density="compact"
              variant="outlined"
              placeholder="Search institutions"
              aria-label="Search institutions"
              prepend-inner-icon="mdi-magnify"
              menu-icon=""
              name="current-institution-search-nofill"
              autocomplete="off"
              hide-no-data
              hide-details
              :loading="searching"
            >
              <template #item="{ item, props: itemProps }">
                <v-list-item v-bind="itemProps" :title="item.raw.name" :subtitle="item.raw.place" />
              </template>
            </v-autocomplete>
            <p v-if="notice" class="text-body-2 text-medium-emphasis mt-2 mb-0" role="status">{{ notice }}</p>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" size="small" rounded @click="menuOpen = false">Cancel</v-btn>
            <v-btn
              color="primary"
              variant="flat"
              size="small"
              rounded
              :disabled="!picked"
              :loading="!!picked && busy === picked.id"
              @click="savePicked"
            >Save</v-btn>
          </v-card-actions>
        </v-card>
      </v-menu>
    </span>
  </div>
</template>

<script setup>
// The line right under an author's name: where they work now, and for whoever may edit the profile, adding and removing
// it (oxjob #4071). Self-contained, so a redesign of the page can put it anywhere. "Last known institution", which we
// read off the author's papers, is a separate row of the details card.
import { computed, nextTick, onBeforeUnmount, ref, toRef, useId, watch } from 'vue';
import filters from '@/filters';
import { searchInstitutions } from '@/components/User/institutionAnswer.js';
import { useCurrentInstitutionsCuration } from '@/composables/useCurrentInstitutionsCuration';

defineOptions({ name: 'AuthorCurrentInstitutions' });

const props = defineProps({
  author: { type: Object, required: true },
  // Who may edit: 'owner', 'organization' (a Member's curator), 'former' (the same, for someone who has moved on: only
  // removing their institution), 'staff' (a site curator), or null for everyone else.
  mode: { type: String, default: null },
});

const { rows, choices, ask, looking, busy, mayRemove, add, remove, undo } = useCurrentInstitutionsCuration({
  author: toRef(props, 'author'),
  mode: toRef(props, 'mode'),
});

const mayAdd = computed(() => (props.mode === 'organization' ? choices.value.length > 0 : ['owner', 'staff'].includes(props.mode)));
const question = computed(() => (props.mode === 'owner' ? 'Where do you work now?' : 'Add current institution'));

const line = ref(null);
const askId = `current-institution-ask-${useId()}`;
// The button just pressed is gone once it's saved: the keyboard goes on from "Add another".
async function focusOnward() {
  await nextTick();
  line.value?.querySelector('[aria-haspopup]')?.focus();
}
async function sayYes() {
  if (await add(ask.value)) focusOnward();
}

const menuOpen = ref(false);
const searchBox = ref(null);
const picked = ref(null);
const searchText = ref('');
const found = ref([]);
const searching = ref(false);
const notice = ref('');

watch(menuOpen, (open) => {
  if (!open) return;
  picked.value = null;
  searchText.value = '';
  found.value = [];
  notice.value = '';
});
watch(() => props.author?.id, () => { menuOpen.value = false; });

let timer = null;
let newest = 0;
watch(searchText, (text) => {
  clearTimeout(timer);
  // Vuetify writes the picked name into the box: not a new search.
  if (picked.value && text === picked.value.name) return;
  const mine = ++newest;
  notice.value = '';
  searching.value = false;
  if (!text || text.trim().length < 2) {
    found.value = [];
    return;
  }
  searching.value = true;
  timer = setTimeout(async () => {
    let results = [];
    let words = 'No match. Try the full name.';
    try {
      results = await searchInstitutions(text);
    } catch {
      words = "Search isn't working right now. Please try again in a moment.";
    }
    if (mine !== newest) return;
    found.value = results;
    searching.value = false;
    notice.value = results.length ? '' : words;
  }, 200);
});
onBeforeUnmount(() => { clearTimeout(timer); newest += 1; });

async function savePicked() {
  if (!picked.value || !await add(picked.value)) return;
  menuOpen.value = false;
  focusOnward();
}
</script>

<style scoped>
.current-institutions {
  row-gap: 4px;
}
/* Finding out what to ask: the space is kept, so nothing jumps, and there is nothing to tap yet. */
.ci-looking {
  visibility: hidden;
}
.ci-row {
  display: inline-flex;
  align-items: center;
}
.ci-removing {
  text-decoration: line-through !important;
  opacity: 0.6;
}
.ci-add {
  margin-right: 8px;
}
</style>
