// The 30-day privacy notice (oxjob #3827): up until the change takes effect, then gone by itself.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POLICY_CHANGE, isPolicyChangeAhead, usePolicyNotice } from '../composables/usePolicyNotice';

const store = new Map();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('window', { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
});

describe('privacy policy notice', () => {
  it('ends on the day the change takes effect', () => {
    expect(isPolicyChangeAhead(Date.UTC(2027, 0, 25, 23))).toBe(true);
    expect(isPolicyChangeAhead(POLICY_CHANGE.takesEffect)).toBe(false);
  });

  it('shows until dismissed, and stays dismissed in this browser', () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 26)));
    const { isNoticeOpen, openNotice, dismissNotice } = usePolicyNotice();
    openNotice();
    expect(isNoticeOpen.value).toBe(true);
    dismissNotice();
    expect(isNoticeOpen.value).toBe(false);
    openNotice();
    expect(isNoticeOpen.value).toBe(false);
    vi.useRealTimers();
  });
});
