<template>
  <div v-if="isNoticeOpen" class="policy-notice-banner" role="region" aria-label="Privacy policy change">
    <div>
      Our privacy policy changes on {{ POLICY_CHANGE.dateLabel }}: organizations with an annual plan will get monthly usage totals.
      <!-- novice-link: keeps App.vue from painting it blue, unreadable on this dark bar -->
      <router-link to="/privacy#changes" class="policy-notice-link novice-link">See what changes</router-link>
    </div>
    <button type="button" class="policy-notice-close" aria-label="Dismiss" @click="dismissNotice">
      <v-icon size="16">mdi-close</v-icon>
    </button>
  </div>
</template>

<script setup>
import { onMounted } from 'vue';
import { POLICY_CHANGE, usePolicyNotice } from '@/composables/usePolicyNotice';

defineOptions({ name: 'PolicyNoticeBanner' });

const { isNoticeOpen, openNotice, dismissNotice } = usePolicyNotice();
onMounted(openNotice);
</script>

<style scoped>
.policy-notice-banner {
  /* In-flow, like the other banners (oxjob #853): pushes the bar + page down, scrolls away with them. */
  background-color: #1f2937;
  color: #ffffff;
  padding: 4px 16px;
  min-height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  font-size: 12px;
  font-weight: 500;
}

.policy-notice-link {
  color: #ffffff;
  text-decoration: underline;
  white-space: nowrap;
}

.policy-notice-close {
  display: inline-flex;
  color: #ffffff;
  opacity: 0.85;
}

.policy-notice-close:hover {
  opacity: 1;
}

@media print {
  .policy-notice-banner {
    display: none;
  }
}
</style>
