<template>
  <v-container fluid class="auth-page fill-height">
    <v-row class="fill-height" align="center" justify="center">
      <v-col cols="12" sm="8" md="5" lg="4" xl="3">

        <!-- Bad link (missing/foreign return URL or request id), or a request that expired or was used -->
        <div v-if="!isValidRequest || infoState === 'gone'" class="text-center">
          <v-icon size="64" color="warning" class="mb-4">mdi-link-off</v-icon>
          <h1 class="text-h4 font-weight-bold mb-2">
            {{ !isValidRequest ? "This link isn't valid" : goneReason === "expired" ? "This link has expired" : "This request isn't available" }}
          </h1>
          <p class="text-body-1 text-medium-emphasis mb-6">
            <template v-if="isValidRequest && goneReason !== 'expired'">It may have been used already, or more than 10 minutes have passed, or it hasn't reached us yet: try again in a moment. </template>Go back to your app and connect OpenAlex again.
          </p>
          <v-btn v-if="isValidRequest" variant="text" @click="loadInfo">Try again</v-btn>
          <v-btn variant="text" :to="{ name: 'Home' }">Go to OpenAlex</v-btn>
        </div>

        <div v-else-if="infoState === 'loading'" class="text-center">
          <v-progress-circular indeterminate />
        </div>

        <div v-else-if="infoState === 'error'" class="text-center">
          <v-icon size="64" color="warning" class="mb-4">mdi-cloud-alert-outline</v-icon>
          <h1 class="text-h4 font-weight-bold mb-2">We couldn't load this request</h1>
          <p class="text-body-1 text-medium-emphasis mb-6">
            Try again in a moment. If it keeps happening, go back to your app and connect again.
          </p>
          <v-btn variant="flat" color="primary" @click="loadInfo">Try again</v-btn>
        </div>

        <!-- Consent -->
        <div v-else>
          <div class="text-center mb-8">
            <v-icon size="56" class="mb-3">mdi-shield-key-outline</v-icon>
            <h1 class="text-h4 font-weight-bold mb-2">Connect to OpenAlex</h1>
            <p class="text-body-1 text-medium-emphasis">
              <strong>{{ clientName }}</strong> wants to query OpenAlex on your behalf and, if you ask it to, curate your author profile.
            </p>
          </div>

          <v-alert v-if="!info.verified" :type="isLocalApp ? 'info' : 'warning'" variant="tonal" density="compact" class="mb-4">
            <template v-if="isLocalApp">OpenAlex can't verify apps on your computer: this name was chosen by the app itself</template>
            <template v-else>Not verified by OpenAlex: this name was chosen by the app itself</template><template v-if="info.client_id_host"> (its details come from <bdi class="oauth-host">{{ info.client_id_host }}</bdi>)</template>.
          </v-alert>

          <v-card flat class="pa-6" :loading="isLoading" :disabled="isLoading">
            <div class="text-body-2 mb-1 text-medium-emphasis">After you allow, access goes to</div>
            <div class="text-body-1 font-weight-medium oauth-host" :class="destination.warning ? 'mb-1' : 'mb-4'">
              <bdi>{{ destination.text }}</bdi>
              <v-chip v-if="info.verified" size="small" color="success" variant="tonal" prepend-icon="mdi-check-decagram" class="ml-2">
                Verified by OpenAlex
              </v-chip>
            </div>
            <p v-if="destination.warning" class="text-body-2 text-medium-emphasis mb-4 oauth-host">{{ destination.warning }}</p>

            <div class="text-body-2 mb-1 text-medium-emphasis">Signed in as</div>
            <div class="text-body-1 font-weight-medium mb-4">{{ userEmail }}</div>

            <div class="text-body-2 mb-1 text-medium-emphasis">Searches will use</div>
            <div class="text-body-1 font-weight-medium mb-1">
              <template v-if="isOrgOwner && organizationName">
                the <strong>{{ organizationName }}</strong> organization API key
              </template>
              <template v-else>
                your <strong>personal</strong> API key
              </template>
            </div>
            <p class="text-body-2 text-medium-emphasis mb-6">
              <template v-if="isOrgOwner && organizationName">
                You own this organization, so its budget is spent instead of your personal one.
              </template>
              <template v-else>
                Every search {{ clientName }} runs counts against your daily budget, the same as the API.
              </template>
              Profile changes (claiming your author profile, adding or removing works) go through your account as curations, which are recorded and reversible. It can't change anything else about your account.
            </p>

            <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact" class="mb-4">
              {{ errorMessage }}
            </v-alert>

            <v-btn block size="large" color="primary" variant="flat" class="mb-2" @click="approve">
              Allow
            </v-btn>
            <v-btn block size="large" variant="text" @click="deny">
              Cancel
            </v-btn>
          </v-card>

          <p class="text-center mt-6 text-body-2 text-medium-emphasis">
            Not you?
            <a href="#" class="text-primary font-weight-medium" @click.prevent="switchAccount">Log in as someone else</a>
          </p>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useStore } from 'vuex';
import { useRouter, useRoute } from 'vue-router';
import { useHead } from '@unhead/vue';
import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import { oauthReturnUrlIsAllowed, oauthRequestInfoUrl, oauthDestination, oauthRequestInfoIsValid } from '@/oauthConsent';

defineOptions({ name: 'OAuthConsentPage' });

const store = useStore();
const router = useRouter();
const route = useRoute();

useHead({ title: 'Connect to OpenAlex' });

const isLoading = ref(false);
const errorMessage = ref('');

const requestId = computed(() => String(route.query.request || ''));
const returnUrl = computed(() => String(route.query.return || ''));

const isValidRequest = computed(() =>
  /^[A-Za-z0-9_-]{20,64}$/.test(requestId.value) && oauthReturnUrlIsAllowed(returnUrl.value)
);

// Who the app is and where access goes come from the MCP Worker, by request id, never from this page's URL: anyone
// can edit the link, and anyone can register an app called "Claude" (oxjob #2323). `shown` pins what is on screen
// to the request it describes, so Allow can only approve the request whose details the person read.
const info = ref(null);
const shown = ref(null); // { requestId, returnUrl } of the request on screen
const infoState = ref('loading'); // loading | ready | gone | error
const goneReason = ref(''); // expired: its time ran out on this page; missing: the Worker didn't find it
const clientName = computed(() => String(info.value?.client_name || 'This app').slice(0, 120));
const destination = computed(() => oauthDestination(info.value));
const isLocalApp = computed(() => info.value?.redirect_kind !== 'web');

let loadSeq = 0;
let loadAbort = null;
let expiryTimer = null;
let deadline = 0;
const MISS_RETRY_MS = [700, 2000]; // KV is eventually consistent: a just-parked request can miss for a moment.
const FETCH_TIMEOUT_MS = 10000;

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
});

const fetchInfo = async (target, signal) => {
  for (let attempt = 0; ; attempt++) {
    const startedAt = Date.now();
    const resp = await fetch(oauthRequestInfoUrl(target.returnUrl, target.requestId, attempt),
      { credentials: 'omit', cache: 'no-store', signal });
    if (resp.status === 404 && attempt < MISS_RETRY_MS.length) {
      await sleep(MISS_RETRY_MS[attempt], signal);
      continue;
    }
    return { resp, startedAt };
  }
};

const loadInfo = async () => {
  const seq = ++loadSeq;
  loadAbort?.abort();
  clearTimeout(expiryTimer);
  info.value = null;
  shown.value = null;
  isLoading.value = false;
  errorMessage.value = '';
  infoState.value = 'loading';
  goneReason.value = '';
  if (!isValidRequest.value) return;
  const target = { requestId: requestId.value, returnUrl: returnUrl.value };
  const abort = new AbortController();
  loadAbort = abort;
  const timeout = setTimeout(() => abort.abort(new Error('timed out')), FETCH_TIMEOUT_MS);
  try {
    const { resp, startedAt } = await fetchInfo(target, abort.signal);
    if (seq !== loadSeq) return; // the route moved on while this was loading
    if (resp.status === 404) {
      goneReason.value = 'missing';
      infoState.value = 'gone';
      return;
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = await resp.json();
    if (seq !== loadSeq) return;
    if (!oauthRequestInfoIsValid(body)) throw new Error('unexpected answer');
    // Count the time left from when the request went out, not from now: a slow answer has already used some of it.
    deadline = startedAt + body.expires_in * 1000;
    const left = deadline - Date.now();
    if (left <= 0) {
      goneReason.value = 'expired';
      infoState.value = 'gone';
      return;
    }
    info.value = body;
    shown.value = target;
    infoState.value = 'ready';
    expiryTimer = setTimeout(() => { if (seq === loadSeq) { goneReason.value = 'expired'; infoState.value = 'gone'; } }, left);
  } catch (e) {
    if (seq !== loadSeq) return;
    console.warn('OAuth consent: could not load the request', e);
    infoState.value = 'error';
  } finally {
    clearTimeout(timeout);
  }
};
watch([requestId, returnUrl], loadInfo);
onMounted(loadInfo);
onBeforeUnmount(() => { loadSeq++; loadAbort?.abort(); clearTimeout(expiryTimer); });

// The request on screen, or null if the URL no longer matches it (then nothing is approved or denied).
const shownRequest = () => {
  const t = shown.value;
  if (t && Date.now() >= deadline) { goneReason.value = 'expired'; infoState.value = 'gone'; } // a background tab's timer can run late
  return t && t.requestId === requestId.value && t.returnUrl === returnUrl.value && infoState.value === 'ready' ? t : null;
};

const userEmail = computed(() => store.getters['user/userEmail']);
const isOrgOwner = computed(() => store.getters['user/isOrgOwner']);
const organizationName = computed(() => store.getters['user/organizationName']);

const goBack = (target, params) => {
  const u = new URL(target.returnUrl);
  u.searchParams.set('request', target.requestId);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  window.location.assign(u.toString());
};

const approve = async () => {
  const target = shownRequest();
  if (!target) return;
  const seq = loadSeq;
  isLoading.value = true;
  errorMessage.value = '';
  try {
    const resp = await axios.post(
      urlBase.userApi + '/oauth/consent',
      { request_id: target.requestId, client_name: clientName.value },
      axiosConfig({ userAuth: true })
    );
    if (seq !== loadSeq) return; // the page moved on to another request (or closed) meanwhile
    goBack(target, { code: resp.data.code });
  } catch (e) {
    if (seq !== loadSeq) return;
    isLoading.value = false;
    if (e.response?.status === 401) {
      router.push({ name: 'Login', query: { redirect: route.fullPath } });
      return;
    }
    errorMessage.value = e.response?.data?.message || 'Something went wrong. Please try again.';
  }
};

const deny = () => {
  const target = shownRequest();
  if (target) goBack(target, { error: 'access_denied' });
};

const switchAccount = () => {
  store.commit('user/logout');
  router.push({ name: 'Login', query: { redirect: route.fullPath } });
};
</script>

<style scoped lang="scss">
.auth-page {
  min-height: 100vh;
}
// A long, attacker-chosen host must wrap, never clip: the end of a host is the part that says whose it is.
.oauth-host {
  overflow-wrap: anywhere;
  direction: ltr;
}
</style>
