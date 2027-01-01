<template>
  <v-container class="welcome-page d-flex justify-center align-center">
    <v-card class="welcome-card" width="440" rounded="xl" elevation="0">
      <div v-if="loading" class="text-center py-8">
        <v-progress-circular indeterminate color="primary" size="32" width="3" />
      </div>
      <template v-else>
        <h1 class="text-h6 font-weight-medium mb-2">{{ suggestion ? copy.confirm(suggestion.name) : copy.ask }}</h1>
        <p class="text-caption text-medium-emphasis mb-5">{{ copy.why }}</p>
        <v-alert v-if="failed" type="warning" variant="tonal" density="compact" class="mb-4">{{ failed }}</v-alert>
        <template v-if="suggestion">
          <v-btn block size="large" color="primary" variant="flat" rounded="lg" :loading="saving"
                 @click="save({ answer: 'institution', id: suggestion.id })">
            {{ copy.yes }}
          </v-btn>
          <v-btn block variant="text" rounded="lg" class="mt-2" :disabled="saving" @click="suggestion = null">{{ copy.no }}</v-btn>
        </template>
        <v-btn v-if="suggestion" block variant="text" rounded="lg" :disabled="saving" @click="save({ answer: 'none' })">{{ copy.none }}</v-btn>
        <InstitutionPicker v-else :saving="saving" @answer="save" />
      </template>
    </v-card>
  </v-container>
</template>

<script setup>
// The one question a new account answers before going on (oxjob #4031). router.beforeEach sends people here while
// users-api says institution_needed, with where they were going in ?redirect.
import { ref, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import { sanitizeRedirectPath } from '@/util';
import InstitutionPicker from '@/components/User/InstitutionPicker.vue';
import { copy, answerToShow } from '@/components/User/institutionAnswer.js';
import { afterQuestion } from '@/institutionQuestion';

defineOptions({ name: 'WelcomeInstitution' });

const store = useStore();
const route = useRoute();
const router = useRouter();

const loading = ref(true);
const saving = ref(false);
const failed = ref('');  // what went wrong with the last save
const suggestion = ref(null);

function goOn() {
  router.replace(afterQuestion(sanitizeRedirectPath(route.query.redirect, '/')));
}

// It's one question, not a lock: if we can't ask it or save the answer, the person goes on.
function letThrough() {
  store.commit('user/passInstitutionQuestion');
  goOn();
}

onMounted(async () => {
  try {
    const state = await store.dispatch('user/fetchInstitutionAnswer');
    if (!state.needed) return goOn();
    suggestion.value = state.suggestion?.id && state.suggestion?.name ? state.suggestion : null;
    loading.value = false;
  } catch (e) {
    console.error('Loading the institution question failed:', e?.message);
    letThrough();
  }
});

async function save(body) {
  if (saving.value) return;
  saving.value = true;
  try {
    await store.dispatch('user/saveInstitutionAnswer', answerToShow(body));
    goOn();
  } catch (e) {
    console.error('Saving the institution failed:', e?.message);
    const refused = e?.response?.status === 400 && e.response.data?.message;
    if (failed.value && !refused) return letThrough();
    failed.value = refused || copy.tryAgain;
    if (refused) suggestion.value = null;
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
/* The page's logo sits over the top 72px, so on a phone the card starts below it (oxjob #4381). */
.welcome-page {
  min-height: 100vh;
  padding-top: 88px;
  padding-bottom: 88px;
}
.welcome-card {
  padding: 36px 32px;
  border: 1px solid rgba(0, 0, 0, 0.08);
}
</style>
