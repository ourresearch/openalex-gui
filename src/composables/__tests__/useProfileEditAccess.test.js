// oxjob #2114: a member institution's owners and curators see the editing tools on their people's profiles. users-api
// decides; the page asks only for those two roles, and anything but a clear yes is a no.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { effectScope, ref, reactive, nextTick } from 'vue';

const store = { state: { user: reactive({ id: null, organizationRole: null }) } };
vi.mock('vuex', () => ({ useStore: () => store }));
vi.mock('@/apiConfig', () => ({ urlBase: { userApi: 'https://users' }, axiosConfig: () => ({}) }));
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
const axios = (await import('axios')).default;
const { useProfileEditAccess } = await import('@/composables/useProfileEditAccess');

const flush = async () => { await nextTick(); await new Promise((r) => setTimeout(r)); };
let scope;
const ask = (id = ref('A1')) => scope.run(() => useProfileEditAccess(id));

describe('useProfileEditAccess', () => {
  afterEach(() => scope.stop());
  beforeEach(() => {
    scope = effectScope();
    axios.get.mockReset();
    axios.get.mockResolvedValue({ data: { may_edit: true, as: 'organization' } });
    Object.assign(store.state.user, { id: 'u1', organizationRole: 'curator' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it.each(['owner', 'curator'])('asks users-api for an organization %s', async (role) => {
    store.state.user.organizationRole = role;
    const { orgMayEdit } = ask();
    await flush();
    expect(axios.get.mock.calls[0][0]).toMatch(/\/authors\/A1\/edit-access$/);
    expect(orgMayEdit.value).toBe(true);
  });

  it.each([['member', 'u1'], [null, 'u1'], ['curator', null]])('never asks for role %s, user %s', async (role, id) => {
    Object.assign(store.state.user, { id, organizationRole: role });
    const { orgMayEdit } = ask();
    await flush();
    expect(axios.get).not.toHaveBeenCalled();
    expect(orgMayEdit.value).toBe(false);
  });

  it('a refusal, a failed call or no profile is a no', async () => {
    axios.get.mockResolvedValueOnce({ data: { may_edit: false, as: null } });
    const refused = ask();
    await flush();
    expect(refused.orgMayEdit.value).toBe(false);
    axios.get.mockRejectedValueOnce(new Error('503'));
    const failed = ask();
    await flush();
    expect(failed.orgMayEdit.value).toBe(false);
    axios.get.mockClear();
    ask(ref(''));
    await flush();
    expect(axios.get).not.toHaveBeenCalled();
  });

  it("a slow yes for one profile never opens the next one", async () => {
    let answerFirst;
    axios.get.mockReturnValueOnce(new Promise((r) => { answerFirst = r; }));
    axios.get.mockResolvedValueOnce({ data: { may_edit: false, as: null } });
    const id = ref('A1');
    const { orgMayEdit } = ask(id);
    await flush();
    id.value = 'A2';
    await flush();
    answerFirst({ data: { may_edit: true, as: 'organization' } });
    await flush();
    expect(orgMayEdit.value).toBe(false);
  });
});
