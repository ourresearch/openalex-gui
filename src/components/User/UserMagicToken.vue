<template>
  <v-container class="d-flex justify-center align-center fill-height">
    <!-- Ready state: require an explicit click before consuming the token.
         Email security scanners (Mimecast, Defender Safe Links, Proofpoint, …)
         pre-fetch links and execute page JS, but do not click buttons. Auto-
         logging-in on mount let those scanners consume the single-use token
         before the real user clicked, locking them out (oxjob #321). -->
    <!-- v-show, not v-if: the Turnstile widget lives in this card, and a refused check comes back here and resets it,
         which throws once the card has been removed (oxjob #1999: the page then sat on "You're in" forever). -->
    <v-card v-show="status === 'ready'" class="magic-card text-center" width="400" rounded="xl" elevation="0">
      <v-icon size="28" color="primary" class="mb-4">{{ copy.icon }}</v-icon>
      <h1 class="text-h6 font-weight-medium mb-2">{{ copy.title }}</h1>
      <p class="text-body-2 text-medium-emphasis" :class="isActivation ? 'mb-3' : 'mb-8'">{{ copy.text }}</p>
      <!-- An AI agent asked for this key (oxjob #1697): the person decides, knowing what it is. -->
      <p v-if="isActivation" class="text-body-2 text-medium-emphasis mb-8">
        Only activate it if you, or an assistant you use, asked for it. If you didn't, close this page:
        the key never works unless it's activated.
      </p>
      <!-- Cloudflare Turnstile, invisible unless Cloudflare asks for a click: activating a key an agent asked for
           needs it (users-api), since the agent's call couldn't solve one. -->
      <div ref="turnstileEl" class="turnstile-anchor" />
      <p v-if="tryAgainMessage" class="text-body-2 text-error mb-4" role="alert">{{ tryAgainMessage }}</p>
      <v-btn
        color="primary"
        variant="flat"
        rounded="lg"
        size="large"
        block
        :loading="turnstileChecking"
        @click="doLogin"
      >
        {{ copy.button }}
      </v-btn>
    </v-card>

    <!-- Loading state -->
    <v-card v-if="status === 'loading'" class="magic-card text-center" width="400" rounded="xl" elevation="0">
      <v-progress-circular indeterminate color="primary" size="32" width="3" class="mb-4"/>
      <h1 class="text-h6 font-weight-medium mb-2">{{ isActivation ? 'Activating your key…' : 'Logging you in…' }}</h1>
      <p class="text-body-2 text-medium-emphasis">
        {{ isActivation ? 'Verifying your activation link.' : 'Verifying your login link.' }}
      </p>
    </v-card>

    <!-- Error state: users-api turned the link down. The button only opens the login form, where the person asks for
         a new link, so it doesn't say "Request new link": pressing it sends no email (oxjob #4346). -->
    <v-card v-else-if="status === 'error'" class="magic-card text-center" width="400" rounded="xl" elevation="0">
      <v-icon size="28" color="error" class="mb-4">mdi-alert-circle-outline</v-icon>
      <h1 class="text-h6 font-weight-medium mb-2">{{ isActivation ? 'Activation link expired' : 'Login link expired' }}</h1>
      <p class="text-body-2 text-medium-emphasis mb-8">
        {{ isActivation
          ? 'This link has expired or has already been used. Log in to see your key, or ask your assistant to request it again.'
          : 'This link has expired, was already used, or a newer one was sent. Login links work once and last 24 hours. Use the link in your newest email, or get a new one from the login page.' }}
      </p>
      <v-btn
        color="primary"
        variant="flat"
        rounded="lg"
        size="large"
        block
        @click="goToLogin"
      >
        Go to login
      </v-btn>
    </v-card>

    <!-- Signed up with ORCID, but this isn't the browser that signed in to ORCID, so the iD wasn't linked (#2538):
         offer the Settings link trip here, where they are, instead of a snackbar pointing to Settings. -->
    <v-card v-else-if="status === 'link_orcid'" class="magic-card text-center" width="400" rounded="xl" elevation="0">
      <v-icon size="28" color="success" class="mb-4">mdi-check-circle-outline</v-icon>
      <h1 class="text-h6 font-weight-medium mb-2">{{ claimWords.orcidSignIn.notLinkedTitle }}</h1>
      <p class="text-body-2 text-medium-emphasis mb-8">{{ claimWords.orcidSignIn.notLinked }}</p>
      <v-btn color="primary" variant="flat" rounded="lg" size="large" block @click="linkOrcidHere">
        {{ claimWords.orcidSignIn.linkNow }}
      </v-btn>
      <v-btn variant="text" rounded="lg" class="mt-2" @click="goOn">{{ claimWords.orcidSignIn.notNow }}</v-btn>
    </v-card>

    <!-- Success state (brief, before redirect) -->
    <v-card v-else-if="status === 'done'" class="magic-card text-center" width="400" rounded="xl" elevation="0">
      <v-icon size="28" color="success" class="mb-4">mdi-check-circle-outline</v-icon>
      <h1 class="text-h6 font-weight-medium mb-2">{{ isActivation ? 'Your key is active' : "You're in" }}</h1>
      <p class="text-body-2 text-medium-emphasis">
        Redirecting you now…
      </p>
    </v-card>
  </v-container>
</template>


<script setup>
import { ref, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import { sanitizeLoginToken, sanitizeRedirectPath } from '@/util';
import { useTurnstile } from '@/composables/useTurnstile';
import { copy as claimWords } from '@/components/Entity/claimCopy.js';
import { startOrcidTrip } from '@/components/Orcid/orcidAuth.js';
import { loginLinkRefused, NOT_THROUGH } from './loginLinkFailure.js';

defineOptions({
  name: 'MagicToken'
});

const store = useStore();
const route = useRoute();
const router = useRouter();

// The org-invitation email links here with ?invite=1 (#317). Most invitees have
// no account yet, so show "accept invitation / set up your account" copy rather
// than the existing-user "log in" framing.
const isInvite = computed(() => !!route.query.invite);

// The activation email for a key an AI agent asked for links here with ?activate=1 (oxjob #1697).
const isActivation = computed(() => !!route.query.activate);

const copy = computed(() => {
  if (isActivation.value) return {
    icon: 'mdi-key-outline',
    title: 'Activate your API key',
    text: 'An AI assistant or app asked for a free OpenAlex API key for your email address. Activating it lets the key start working, with $1 a day of free usage, and signs you in.',
    button: 'Activate my API key',
  };
  if (isInvite.value) return {
    icon: 'mdi-account-multiple-plus-outline',
    title: 'Accept your invitation',
    text: 'Click below to accept and set up your OpenAlex account.',
    button: 'Accept invitation',
  };
  return {
    icon: 'mdi-login-variant',
    title: 'Log in to OpenAlex',
    text: 'Click below to finish logging in.',
    button: 'Log in to OpenAlex',
  };
});

// Turnstile renders on every link page: users-api asks for it only when this click activates an agent's key, and
// a plain login link can be that click too. It's invisible, and an ordinary login never waits for it.
// An activation click waits for it (up to 15 s, with the card still up so a challenge Cloudflare shows stays
// clickable; #2318: 5 s refused people whose check was still running).
const { turnstileEl, turnstileChecking, mountTurnstile, sendWithToken } = useTurnstile();
// Why this click didn't log them in, when pressing the button again can.
const tryAgainMessage = ref('');
// Whether this click waits for the check's token: an activation always; a plain login link only after users-api
// asked for it (that click can approve an agent's key).
const needsCheck = ref(isActivation.value);
onMounted(() => { mountTurnstile(); });

function welcomeSnackbar(loginData) {
  const userName = store.getters['user/userName'];
  // The click finished a sign-up with ORCID and linked the iD (oxjob #2538).
  if (loginData?.orcid_linked) {
    return `${claimWords.orcidSignIn.welcome} ${claimWords.orcidSignIn.linked}`;
  }
  // Opened in another browser than the ORCID sign-in, so the iD wasn't linked: the page says the rest.
  if (loginData?.orcid_not_linked) {
    return claimWords.orcidSignIn.welcome;
  }
  if (loginData?.key_activated) {
    return 'Your API key is active: it now has $1 a day of free usage.';
  }
  // The backend tells us whether this invite created a brand-new account vs.
  // matched an existing one, plus which org they joined.
  if (loginData?.invitation_accepted) {
    const org = loginData.organization_name;
    const joined = org ? ` You've joined ${org}.` : '';
    return loginData.created_account
      ? `Welcome to OpenAlex!${joined}`
      : (userName ? `Welcome back, ${userName}!${joined}` : `Welcome back!${joined}`);
  }
  return userName ? `Welcome back, ${userName}!` : 'Welcome back!';
}

// Start in the "ready" state showing a Log in button. We deliberately do NOT
// consume the token on mount: email link scanners load this page and run its
// JS, but don't click buttons, so gating consumption behind a real click keeps
// the single-use token alive for the actual user (oxjob #321).
// One status for the page (oxjob #1999): 'ready' | 'loading' | 'error' | 'done', set only from this click's own
// login call. It was three flags, and "You're in" showed whenever all three were off.
const status = ref('ready');

const loginWithMagicToken = (token) => store.dispatch('user/loginWithMagicToken', token);

// The answer to this click's login, read by goOn() after it.
let lastLogin = null;

// Where the person goes after the click. Invitees go to their new org's profile, everyone else home, unless an
// explicit redirect survived the round trip through email. That value is attacker-reachable, so validate it before
// navigating (oxjob #855); an invalid one falls back to the same default.
function goOn() {
  const fallback = lastLogin?.invitation_accepted ? '/settings/org-profile'
    : lastLogin?.key_activated ? '/settings/api-key' : '/';
  router.push(sanitizeRedirectPath(route.query.redirect, fallback));
}

// The Settings link trip (orcid.org and back); on return the iD is linked and its profile claimed, as in Settings.
// The profile load after the login can fail (the store lets it); then Settings has the same button.
function linkOrcidHere() {
  const userId = store.getters['user/userId'];
  if (!userId) {
    router.push({ name: 'settings-profile', hash: '#orcid' });
    return;
  }
  startOrcidTrip({ flow: 'settings', userId });
}

const goToLogin = () => {
  // Carry the destination onto the retry: a user whose link expired shouldn't
  // lose where they were headed just because they took too long (oxjob #855).
  const redirect = sanitizeRedirectPath(route.query.redirect, null);
  router.push(redirect ? { name: 'Login', query: { redirect } } : { name: 'Login' });
};

const doLogin = async () => {
  if (turnstileChecking.value) return;
  tryAgainMessage.value = '';
  try {
    const loginData = await sendWithToken((turnstileToken) => {
      status.value = 'loading';
      // Some mail gateways append a stray char (e.g. a quote) to the link's
      // URL; strip anything outside the base64url token alphabet (#8891).
      return loginWithMagicToken({token: sanitizeLoginToken(route.params.token), turnstileToken});
    }, { wait: needsCheck.value });
    lastLogin = loginData;
    store.commit('snackbar', welcomeSnackbar(loginData));
    // Signed in, but the iD wasn't linked: stay here and offer to link it (no redirect until they choose).
    if (loginData?.orcid_not_linked) {
      status.value = 'link_orcid';
      return;
    }
    status.value = 'done';
    // As after linking in Settings (#1475): claim the profile that carries the just-linked iD, in the background.
    if (loginData?.orcid_linked) {
      store.dispatch('user/claimOrcidProfile')
        .then((claimed) => claimed && store.dispatch('user/pollClaim', { timeoutMs: 120000 }))
        .catch((e) => console.error('Claiming the ORCID profile failed:', e));
    }

    // Brief delay to show success state, then redirect
    setTimeout(goOn, 500);
  } catch (e) {
    console.error('Magic link login failed:', e);

    // The human check didn't pass (or hadn't finished): the link is still good, so let them try again.
    if (e.turnstileMessage) {
      tryAgainMessage.value = e.turnstileMessage;
      needsCheck.value = true;
      status.value = 'ready';
      return;
    }

    // The login call itself failed (a profile load that fails after it is handled in the store), so this click did
    // not sign anyone in. An old token in localStorage is not proof that it did (oxjob #1999).
    if (loginLinkRefused(e)) {
      status.value = 'error';
      return;
    }
    // No answer, or our server failed: that says nothing about the link, so keep the button (oxjob #4346).
    tryAgainMessage.value = NOT_THROUGH;
    status.value = 'ready';
  }
};
</script>

<style scoped>
.magic-card {
  /* Roomy, centered, Linear-style: generous padding, hairline border,
     no heavy shadow. Flex column keeps every element (incl. the button)
     centered regardless of Vuetify's default button width. */
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 40px 36px;
  border: 1px solid rgba(0, 0, 0, 0.08);
}

/* Full-width primary CTA — a single, unmistakable action. */
.magic-card :deep(.v-btn) {
  width: 100%;
}
</style>
