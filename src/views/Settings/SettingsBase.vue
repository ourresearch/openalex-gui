<template>
  <div class="settings-layout">
    <!-- Sidebar -->
    <aside class="settings-sidebar">
      <!-- Back to app link -->
      <router-link to="/" class="sidebar-back-link">
        <v-icon size="14">mdi-chevron-left</v-icon>
        Back to app
      </router-link>

      <v-list nav density="compact" class="bg-transparent pa-0">
        <!-- My Settings Section -->
        <div class="sidebar-section-header">My Settings</div>
        <v-list-item
          v-for="item in mySettingsItems"
          :key="item.route"
          :to="item.route"
          :prepend-icon="item.icon"
          :title="item.title"
        />

        <!-- My Stuff Section -->
        <div class="sidebar-section-header">My Stuff</div>
        <v-list-item
          v-for="item in myStuffItems"
          :key="item.route"
          :to="item.route"
          :prepend-icon="item.icon"
          :title="item.title"
        />

        <!-- My Organization Section (only if user has an org and Alice features) -->
        <template v-if="hasOrganization">
          <div class="sidebar-section-header">My Organization</div>
          <v-list-item
            v-for="item in filteredOrgItems"
            :key="item.route"
            :to="item.route"
            :prepend-icon="item.icon"
            :title="item.title"
          />
        </template>

        <!-- Funder portal (oxjob #3033): curators of an organization linked to funder records, during the
             grant curation beta. -->
        <template v-if="isFunderCurator">
          <div class="sidebar-section-header">Funder</div>
          <v-list-item
            v-for="item in funderItems"
            :key="item.route"
            :to="item.route"
            :prepend-icon="item.icon"
            :title="item.title"
          />
        </template>

        <!-- Member Benefits Section (only if user has an org) -->
        <template v-if="hasOrganization">
          <div class="sidebar-section-header">Member Benefits</div>
          <v-list-item
            v-for="item in filteredBenefitsItems"
            :key="item.route"
            :to="item.route"
            :prepend-icon="item.icon"
            :title="item.title"
          />
        </template>

        <!-- Administration Section (site curators and admins) -->
        <template v-if="hasSiteWideAccess">
          <div class="sidebar-section-header">Site Admin</div>
          <v-list-item
            v-for="item in adminItems"
            :key="item.route"
            :to="item.route"
            :prepend-icon="item.icon"
            :title="item.title"
          />
        </template>
      </v-list>
    </aside>

    <!-- Main content area -->
    <main class="settings-content">
      <div class="settings-content-inner" :class="{ 'settings-content-inner--wide': route.meta.wide }">
        <router-view />
      </div>
    </main>

    <!-- Purchase success dialog -->
    <v-dialog v-model="showPurchaseDialog" max-width="420">
      <v-card rounded="lg">
        <v-card-text class="pa-8">
          <div class="d-flex align-center mb-2">
            <v-icon size="28" color="success" class="mr-3">mdi-check-circle</v-icon>
            <div class="text-h6 font-weight-bold">Purchase successful</div>
          </div>
          <div class="text-body-2 text-medium-emphasis">
            Your purchase was successful! Your balance will update within a few minutes.
          </div>
        </v-card-text>
        <v-card-actions class="px-8 pb-6">
          <v-btn
            variant="flat"
            color="primary"
            @click="dismissPurchaseDialog"
          >
            Got it
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import { canSeeUsageReport } from '@/organizationRoles';

defineOptions({ name: 'SettingsBase' });

const store = useStore();
const route = useRoute();
const router = useRouter();

// Purchase success handling
const showPurchaseDialog = ref(false);

onMounted(() => {
  if (route.query.purchase === 'success') {
    showPurchaseDialog.value = true;
  }
});

function dismissPurchaseDialog() {
  showPurchaseDialog.value = false;
  // Clean query params from URL
  const query = { ...route.query };
  delete query.purchase;
  router.replace({ ...route, query });
}

const organizationId = computed(() => store.state.user.organizationId);
const organizationRole = computed(() => store.state.user.organizationRole);
const hasOrganization = computed(() => !!organizationId.value);
const isOrgOwner = computed(() => organizationRole.value === 'owner');
const isCuratorOrOwner = computed(() => ['owner', 'curator'].includes(organizationRole.value));
const hasSiteWideAccess = computed(() => store.getters['user/hasSiteWideAccess']);
// Grant curation ships dark (oxjob #3033): its pages show only with users-api's features.grant_curation.
const grantCurationEnabled = computed(() => store.getters['user/grantCurationEnabled']);
const isFunderCurator = computed(() => store.getters['user/isFunderCurator']);
const mySettingsItems = computed(() => {
  const items = [
    { title: 'General', route: '/settings/profile', icon: 'mdi-account-outline' },
    { title: 'Usage', route: '/settings/usage', icon: 'mdi-chart-bar' },
    { title: 'Labs', route: '/settings/labs', icon: 'mdi-flask-outline' },
  ];
  if (grantCurationEnabled.value) {
    items.splice(2, 0, { title: 'Grant reporting', route: '/settings/grants', icon: 'mdi-hand-coin-outline' });
  }
  // LibKey library links (oxjob #3635), while users-api gives this account features.libkey.
  if (store.state.user.features?.libkey) {
    items.splice(1, 0, { title: 'Your library', route: '/settings/library', icon: 'mdi-library' });
  }
  return items;
});

const funderItems = [
  { title: 'Funder view', route: '/settings/funder-view', icon: 'mdi-view-dashboard-outline' },
  { title: 'Funder record', route: '/settings/funder-record', icon: 'mdi-card-account-details-outline' },
  { title: 'Grants', route: '/settings/funder-grants', icon: 'mdi-cash-multiple' },
  { title: 'Links', route: '/settings/funder-links', icon: 'mdi-link-variant' },
  { title: 'Submit grant data', route: '/settings/funder-upload', icon: 'mdi-upload-outline' },
];

const myStuffItems = computed(() => {
  const items = [
    { title: 'API key', route: '/settings/api-key', icon: 'mdi-key-outline' },
    { title: 'Saved searches', route: '/settings/searches', icon: 'mdi-star-outline' },
    { title: 'Collections', route: '/settings/collections', icon: 'mdi-folder-outline' },
    { title: 'Exports', route: '/settings/exports', icon: 'mdi-download-outline' },
    { title: 'Support requests', route: '/settings/tickets', icon: 'mdi-lifebuoy' },
  ];
  items.splice(2, 0, { title: 'Alerts', route: '/settings/alerts', icon: 'mdi-bell-outline' });
  // Column views (#602) are an OQL-mode feature — hide the page until launch.
  if (store.getters.featureFlags['oql']) {
    items.push({ title: 'Appearance', route: '/settings/appearance', icon: 'mdi-palette-outline' });
  }
  return items;
});

const orgItems = [
  { title: 'General', route: '/settings/org-profile', icon: 'mdi-domain', filter: 'all' },
  { title: 'API', route: '/settings/org-api', icon: 'mdi-api', filter: 'ownerOnly' },
  { title: 'Affiliations', route: '/settings/affiliations', icon: 'mdi-map-marker-outline', filter: 'curatorOrOwner' },
  { title: 'Curations', route: '/settings/curations', icon: 'mdi-pencil', filter: 'curatorOrOwner' },
  { title: 'Members', route: '/settings/org-members', icon: 'mdi-account-group-outline', filter: 'ownerOnly' },
];

const benefitsItems = [
  { title: 'Advisory Board', route: '/settings/advisory-board', icon: 'mdi-vote-outline', filter: 'all' },
  { title: 'Unsub', route: '/settings/unsub', icon: 'mdi-book-open-variant', filter: 'ownerOnly' },
  { title: 'Member Meetings', route: '/settings/member-meetings', icon: 'mdi-calendar-account-outline', filter: 'all' },
];

const adminItems = [
  { title: 'Affiliations', route: '/settings/site-affiliations', icon: 'mdi-map-marker-outline' },
  { title: 'Curations', route: '/settings/site-curations', icon: 'mdi-pencil' },
];

function applyRoleFilter(items) {
  return items.filter(item => {
    if (item.filter === 'ownerOnly' && !isOrgOwner.value) return false;
    if (item.filter === 'curatorOrOwner' && !isCuratorOrOwner.value) return false;
    // A funder organization gets the funder pages in place of affiliation linking (oxjob #3033).
    if (item.route === '/settings/affiliations' && isFunderCurator.value) return false;
    return true;
  });
}

const filteredOrgItems = computed(() => {
  const items = applyRoleFilter(orgItems);
  // The usage report (oxjob #3827), while users-api gives this account features.usage_report.
  if (canSeeUsageReport(store.state.user)) {
    items.splice(1, 0, { title: 'Usage', route: '/settings/org-usage', icon: 'mdi-chart-bar' });
  }
  return items;
});
const filteredBenefitsItems = computed(() => applyRoleFilter(benefitsItems));
</script>

<style lang="scss" scoped>
.settings-layout {
  display: flex;
  min-height: calc(100vh - var(--chrome-height));
  background-color: #FAFAFA;
}

.settings-sidebar {
  width: 240px;
  min-width: 240px;
  padding: 16px 12px;
  border-right: 1px solid #E5E5E5;
  background: #FFFFFF;
  position: sticky;
  /* The main bar scrolls away, so once this sidebar reaches the viewport top
     there's no chrome above it — pin at 0, full viewport height (oxjob #853). */
  top: 0;
  height: 100vh;
  overflow-y: auto;
}

.sidebar-back-link {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 12px;
  margin-bottom: 16px;
  font-size: 13px;
  font-weight: 500;
  color: #6B6B6B;
  text-decoration: none;
  border-radius: 6px;
  transition: all 0.15s ease;

  &:hover {
    background-color: #F5F5F5;
    color: #1A1A1A;
    text-decoration: none;
  }
}

.sidebar-section-header {
  font-size: 11px;
  font-weight: 600;
  color: #9CA3AF;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  padding: 20px 12px 8px;

  &:first-of-type {
    padding-top: 8px;
  }
}

.settings-content {
  flex: 1;
  padding: 48px;
  overflow-y: auto;
}

.settings-content-inner {
  max-width: 680px;
}

/* Tables and dashboards (the funder portal, oxjob #3033) need more room than a settings form. */
.settings-content-inner--wide {
  max-width: 1120px;
}

@media (max-width: 768px) {
  .settings-layout {
    flex-direction: column;
  }

  .settings-sidebar {
    width: 100%;
    min-width: 100%;
    height: auto;
    position: relative;
    top: 0;
    border-right: none;
    border-bottom: 1px solid #E5E5E5;
    padding: 12px;
  }

  .settings-content {
    padding: 24px 16px;
  }
}
</style>
