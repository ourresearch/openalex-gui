// The notice our privacy policy promises 30 days before a significant change takes effect (oxjob #3827).
// It shows to everyone, signed in or not, until the day of the change or until dismissed in this browser.
import { ref } from 'vue';

export const POLICY_CHANGE = {
  id: 'privacy-2027-01-26',
  dateLabel: 'January 26, 2027',
  takesEffect: Date.UTC(2027, 0, 26),
};

const STORAGE_KEY = `dismissedNotice:${POLICY_CHANGE.id}`;

export const isPolicyChangeAhead = (now = Date.now()) => now < POLICY_CHANGE.takesEffect;

// Shared by the banner and App.vue, which reserves its height. False until the browser has been asked (no server render).
const isNoticeOpen = ref(false);

export function usePolicyNotice() {
  const openNotice = () => {
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      // storage blocked: show it
    }
    isNoticeOpen.value = isPolicyChangeAhead() && !dismissed;
  };
  const dismissNotice = () => {
    isNoticeOpen.value = false;
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // storage blocked: it comes back on the next visit
    }
  };
  return { isNoticeOpen, openNotice, dismissNotice };
}
