import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';

const dispatch = vi.fn(async () => []);
vi.mock('vuex', () => ({ useStore: () => ({ dispatch, commit: vi.fn(), state: { user: {} }, getters: {} }) }));
vi.mock('@/apiConfig', () => ({ urlBase: { api: '', userApi: '' }, axiosConfig: () => ({}) }));

import { useAuthorWorksCuration } from '../useAuthorWorksCuration';

// EntityPage calls reconcile() after names are removed from a profile, so the works' pending marks show without a
// reload. It wasn't returned, and every such removal ended in "reconcile is not a function" (Sentry OPENALEX-GUI-5).
describe('useAuthorWorksCuration', () => {
  it('offers reconcile, which reads the edits again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scope = effectScope();
    const curation = scope.run(() => useAuthorWorksCuration({ authorId: ref('https://openalex.org/A1'), works: ref([]) }));
    await curation.reconcile();
    expect(dispatch).toHaveBeenCalledWith('user/fetchAuthorCurations', 'https://openalex.org/A1');
    scope.stop();
    warn.mockRestore();
  });
});
