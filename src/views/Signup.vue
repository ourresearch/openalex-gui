<template>
  <v-container fluid class="auth-page fill-height">
    <v-row class="fill-height" align="center" justify="center">
      <v-col cols="12" sm="8" md="5" lg="4" xl="3">
        <!-- Email sent confirmation -->
        <div v-if="magicLinkSent" class="text-center">
          <v-icon size="64" color="success" class="mb-4">mdi-email-check</v-icon>
          <h1 class="text-h4 font-weight-bold mb-2">Check your email</h1>
          <p class="text-body-1 mb-2">
            We sent a link to <strong>{{ magicLinkEmail }}</strong>
          </p>
          <p class="text-body-2 text-medium-emphasis mb-6">
            Click the link in the email to complete your signup. The link works once and expires in 24 hours.
            <br>Don't see it? Check your spam folder.
          </p>
          <v-btn variant="text" @click="resetForm">
            Use a different email
          </v-btn>
        </div>

        <!-- Signup form -->
        <div v-else>
          <div class="text-center mb-8">
            <h1 class="text-h4 font-weight-bold mb-2">Create your account</h1>
            <p class="text-body-1 text-medium-emphasis">
              Sign up to create alerts and save searches.
            </p>
          </div>

          <v-card flat class="pa-6" :loading="isLoading" :disabled="isLoading">
            <OrcidSignInButton flow="signup" :redirect="$route.query.redirect" />
            <form @submit.prevent="submit">
              <v-text-field
                variant="outlined"
                density="comfortable"
                type="text"
                :name="oneName ? 'name' : 'given-name'"
                :autocomplete="oneName ? 'name' : 'given-name'"
                id="signup-first-name"
                v-model="firstName"
                autofocus
                :label="oneName ? 'Your name' : 'First name'"
                hide-details
                class="mb-3"
              />
              <v-text-field
                v-if="!oneName"
                variant="outlined"
                density="comfortable"
                type="text"
                name="family-name"
                autocomplete="family-name"
                id="signup-last-name"
                v-model="lastName"
                label="Last name"
                hide-details
              />
              <div class="text-right mb-3">
                <v-btn variant="text" size="small" class="text-medium-emphasis px-1" @click="oneName = !oneName">
                  {{ oneName ? 'I have a first and last name' : 'I only have one name' }}
                </v-btn>
              </div>

              <v-text-field
                variant="outlined"
                density="comfortable"
                type="email"
                id="signup-email"
                name="email"
                v-model="email"
                label="Email address"
                :error-messages="emailErrorMessage"
                @keyup.enter="submit"
              />
              
              <!-- Institutional email hint -->
              <v-alert
                v-if="showInstitutionalHint"
                type="info"
                variant="tonal"
                density="compact"
                class="mt-3"
              >
                We recommend using your institutional or work email if you have one, for faster support.
              </v-alert>

              <!-- Cloudflare Turnstile (oxjob #252 Phase 4) -->
              <div ref="turnstileEl" class="turnstile-anchor" />
              <v-alert
                v-if="turnstileError"
                type="warning"
                variant="tonal"
                density="compact"
                class="mt-3"
              >
                {{ turnstileError }}
              </v-alert>

              <v-btn
                block
                size="large"
                :disabled="isFormDisabled"
                :loading="turnstileChecking"
                color="primary"
                variant="flat"
                class="mt-6"
                @click="submit"
              >
                Send signup link
              </v-btn>
            </form>
          </v-card>

          <p class="text-center mt-6 text-body-2">
            Already have an account?
            <router-link :to="{ name: 'Login', query: $route.query }" class="text-primary font-weight-medium">
              Log in
            </router-link>
          </p>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue';
import { useStore } from 'vuex';
import { useRouter, useRoute } from 'vue-router';
import { useHead } from '@unhead/vue';
import { useTurnstile } from '@/composables/useTurnstile';
import { sanitizeRedirectPath } from '@/util';
import OrcidSignInButton from '@/components/Orcid/OrcidSignInButton.vue';
import { fullName } from '@/components/User/signupName.js';

defineOptions({ name: 'SignupPage' });

const store = useStore();
const router = useRouter();
const route = useRoute();

useHead({ title: 'Sign up for OpenAlex' });

// state
// Pre-fill from ?email= so a user bounced here from the login form (their email
// had no account) doesn't have to retype it.
const email = ref(route.query.email || '');
const firstName = ref('');
const lastName = ref('');
const oneName = ref(false);
const isLoading = ref(false);
const isEmailAlreadyInUse = ref(false);
const magicLinkSent = ref(false);
const magicLinkEmail = ref('');

// Cloudflare Turnstile (oxjob #252 Phase 4).
// A click waits for the invisible check (turnstileChecking) with the card still enabled, so a challenge Cloudflare
// shows stays clickable (#2318).
const { turnstileEl, turnstileError, turnstileChecking, mountTurnstile, sendWithToken } = useTurnstile();

// Check if email is a common personal email provider
const isPersonalEmail = computed(() => {
  const personalDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'aol.com', 'icloud.com', 'mail.com', 'protonmail.com', 'live.com', 'msn.com'];
  const emailDomain = email.value.split('@')[1]?.toLowerCase();
  return personalDomains.includes(emailDomain);
});

const showInstitutionalHint = computed(() => {
  return isPersonalEmail.value && email.value.includes('@');
});

const emailErrorMessage = computed(() => {
  if (isEmailAlreadyInUse.value) return 'This email already has an account. Try logging in instead.';
  return undefined;
});

const isFormDisabled = computed(() => {
  const emailRegex = /^[^@]+@[^@]+\.[^@]+$/;
  const isEmailValid = emailRegex.test(email.value);
  const isNameValid = !!firstName.value?.trim() && (oneName.value || !!lastName.value?.trim());
  return isLoading.value || !isEmailValid || !isNameValid;
});

// Redirect if already logged in
onMounted(() => {
  const userId = store.getters['user/userId'];
  if (userId) {
    router.push(sanitizeRedirectPath(route.query.redirect));
    return;
  }
  // Mount Turnstile after the form is in the DOM.
  nextTick(() => mountTurnstile());
});

const resetForm = () => {
  magicLinkSent.value = false;
  magicLinkEmail.value = '';
  email.value = '';
  firstName.value = '';
  lastName.value = '';
  oneName.value = false;
  isEmailAlreadyInUse.value = false;
};

const submit = async () => {
  if (isFormDisabled.value || turnstileChecking.value) return;
  isEmailAlreadyInUse.value = false;

  try {
    await sendWithToken((turnstileToken) => {
      isLoading.value = true;
      return store.dispatch('user/requestSignupEmail', {
        email: email.value,
        displayName: fullName(firstName.value, oneName.value ? '' : lastName.value),
        turnstileToken,
        // Carry the destination into the emailed link so a user who signs up
        // mid-task lands back where they started (oxjob #855).
        redirect: route.query.redirect,
      });
    });
    magicLinkEmail.value = email.value;
    magicLinkSent.value = true;
  } catch (e) {
    if (e.response?.status === 409) {
      isEmailAlreadyInUse.value = true;
    } else if (e.turnstileMessage) {
      turnstileError.value = e.turnstileMessage;
    } else if ((e.response?.status === 400 || e.response?.status === 429)
               && e.response?.data?.message) {
      // 400: email-validation rejection (no_tld / reserved / disposable / no_mx / syntax)
      // 429: per-IP or per-domain signup rate-limit (see signup_rate_limit.py)
      store.commit('snackbar', e.response.data.message);
    } else {
      store.commit('snackbar', 'Something went wrong. Please try again.');
    }
  } finally {
    isLoading.value = false;
  }
};
</script>

<style scoped lang="scss">
.auth-page {
  min-height: 100vh;
  background: #fff;
  max-width: 100% !important;
  padding: 0;
}
</style>