// The facet list is built once per entity type, not on every lookup (oxjob #1686): rebuilding it was most of the
// server's work on a record page. These hold what a cached list could get wrong.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { computed } from 'vue';
import axios from 'axios';
import { facetConfigs } from '@/facetConfigs';
import { getFacetConfig } from '@/facetConfigUtils';
import { setFeatureFlagSource, CLINICAL_TRIALS_FLAG } from '@/featureFlags';
import { fetchMetaCatalog } from '@/metaCatalog';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('@/apiConfig', () => ({ urlBase: { api: 'https://api.test' } }));

afterEach(() => setFeatureFlagSource(() => ({})));

describe('facet lists built once', () => {
  it('a lookup finds the same config each time, without a rebuild', () => {
    expect(getFacetConfig('works', 'type')).toBe(getFacetConfig('works', 'type'));
    expect(getFacetConfig('works', 'type').entityToFilter).toBe('works');
    expect(getFacetConfig('authors', 'cited_by_count')).not.toBe(getFacetConfig('works', 'cited_by_count'));
  });
  it('a caller that sorts or empties its array changes nobody else\'s', () => {
    const before = facetConfigs('works').map((c) => c.key);
    facetConfigs('works').reverse().length = 0;
    expect(facetConfigs('works').map((c) => c.key)).toEqual(before);
  });
  it('one person\'s feature flag never shows its facets to the next', () => {
    const trials = () => facetConfigs('works').some((c) => c.key === 'clinical_trials.id');
    const flag = (on) => setFeatureFlagSource(() => ({ [CLINICAL_TRIALS_FLAG]: on }));
    flag(true); expect(trials()).toBe(true); expect(getFacetConfig('works', 'clinical_trials.id')).toBeTruthy();
    flag(false); expect(trials()).toBe(false); expect(getFacetConfig('works', 'clinical_trials.id')).toBeNull();
    flag(true); expect(trials()).toBe(true);
  });
  it('an entity type nobody knows gets its own list, never another\'s', () => {
    expect(facetConfigs('nonsense')).toEqual([]);
    expect(getFacetConfig('nonsense', 'type')).toBeNull();
  });
  it('the live labels replace the built ones, in a computed too', async () => {
    const live = computed(() => facetConfigs('works').filter((c) => c.displayName.startsWith('live ')).length);
    expect(live.value).toBe(0);
    const works = Object.fromEntries(facetConfigs('works').map((c) => [c.key, { display_name: `live ${c.key}` }]));
    axios.get.mockImplementation(async (url) => ({
      data: url.includes('/properties') ? { meta: { version: 'test' }, properties: { works } } : { results: [] },
    }));
    await fetchMetaCatalog();
    expect(live.value).toBeGreaterThan(10);
  });
});
