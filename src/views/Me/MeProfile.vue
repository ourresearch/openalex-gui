<template>
  <div>
    <h1 class="text-h5 font-weight-bold mb-6">General</h1>
    <SettingsSection title="Profile">
      <SettingsRow
        label="Name"
        description="Your display name"
      >
        <input
          v-model="editableName"
          type="text"
          class="settings-text-input"
          placeholder="Enter your name"
          @blur="saveName"
          @keydown.enter="$event.target.blur()"
        />
      </SettingsRow>
      <InstitutionSettingsRow />
      <OrcidSettingsRow id="orcid" />
      <AuthorProfileSection />
    </SettingsSection>

    <SettingsSection id="emails" title="Emails">
      <EmailsList />
    </SettingsSection>

    <SettingsSection title="Account">
      <SettingsRow
        label="Sign out"
        description="Sign out of your OpenAlex account"
      >
        <v-btn
          variant="text"
          class="settings-action"
          @click="logout"
        >
          Sign out
        </v-btn>
      </SettingsRow>
      <SettingsRow
        label="Delete account"
        description="Permanently delete your account and the curations you made"
      >
        <v-btn
          variant="text"
          class="settings-action text-error"
          @click="deleteDialogOpen = true"
        >
          Delete account
        </v-btn>
      </SettingsRow>
    </SettingsSection>

    <DeleteAccountDialog
      v-if="userId"
      v-model="deleteDialogOpen"
      :user-id="userId"
      self-service
      @deleted="onAccountDeleted"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';
import { useHead } from '@unhead/vue';
import SettingsSection from '@/components/Settings/SettingsSection.vue';
import SettingsRow from '@/components/Settings/SettingsRow.vue';
import EmailsList from '@/components/Settings/EmailsList.vue';
import AuthorProfileSection from '@/components/AuthorProfile/AuthorProfileSection.vue';
import InstitutionSettingsRow from '@/components/User/InstitutionSettingsRow.vue';
import OrcidSettingsRow from '@/components/Orcid/OrcidSettingsRow.vue';
import DeleteAccountDialog from '@/components/User/DeleteAccountDialog.vue';

defineOptions({ name: 'MeAbout' });

useHead({ title: 'General' });

const store = useStore();
const router = useRouter();

const userName = computed(() => store.state.user.name);
const editableName = ref(userName.value || '');

watch(userName, (newVal) => {
  editableName.value = newVal || '';
});

const saveName = async () => {
  const trimmedName = editableName.value.trim();
  if (trimmedName && trimmedName !== userName.value) {
    await store.dispatch('user/updateName', trimmedName);
  } else if (!trimmedName) {
    editableName.value = userName.value || '';
  }
};

const userId = computed(() => store.state.user.id);
const deleteDialogOpen = ref(false);

// An admin impersonating this user deleted it: drop back to the admin's
// own session instead of signing the admin out.
const onAccountDeleted = async () => {
  if (store.state.user.impersonatingUserId) {
    await store.dispatch('user/stopImpersonation');
    store.commit('snackbar', 'User deleted');
    router.push('/admin/users');
    return;
  }
  store.commit('user/logout');
  store.commit('snackbar', 'Your account has been deleted');
  router.push('/');
};

const logout = () => {
  store.commit('user/logout');
  store.commit('snackbar', "You're logged out");
  router.push('/');
};
</script>

<style scoped>
.settings-text-input {
  font-size: 14px;
  padding: 0 12px;
  height: 32px;
  border: 1px solid #E5E5E5;
  border-radius: 6px;
  background: #FFFFFF;
  color: #1A1A1A;
  min-width: 200px;
  outline: none;
  transition: border-color 0.15s;
}

.settings-text-input:hover {
  border-color: #D0D0D0;
}

.settings-text-input:focus {
  border-color: #1A1A1A;
}

.settings-text-input::placeholder {
  color: #9CA3AF;
}
</style>
