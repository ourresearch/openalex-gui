// oxjob #4071: "Current institution" under an author's name. Set by the author or their institution's curators, never
// by us; a saved edit waits for the night and can be undone.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { computed, createSSRApp, effectScope, h, nextTick, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';

const dispatch = vi.fn();
const store = { commit: vi.fn(), dispatch, getters: { 'user/organizationId': 'org1' } };
vi.mock('vuex', () => ({ useStore: () => store }));
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
// These two load the store and the router, and with them every page.
vi.mock('@/api', () => ({ api: { getUrl: vi.fn() } }));
vi.mock('@/apiConfig', () => ({ urlBase: { api: 'https://api', userApi: 'https://users' }, axiosConfig: () => ({}) }));
vi.mock('@/filters', () => ({ default: { entityZoomLink: (id) => `/institutions/${id}` } }));
// The component's own tests set what the composable says; every other test uses the real one.
let composableSays = null;
vi.mock('@/composables/useCurrentInstitutionsCuration', async (original) => {
  const real = await original();
  return { useCurrentInstitutionsCuration: (args) => composableSays || real.useCurrentInstitutionsCuration(args) };
});
const axios = (await import('axios')).default;
const { currentInstitutionRows, organizationChoices } = await import('@/currentInstitutions');
const { curationDescriptor, curationSentence, propertyLabel } = await import('@/composables/useCurationDescriptor');
const { useCurrentInstitutionsCuration } = await import('@/composables/useCurrentInstitutionsCuration');
const { default: AuthorCurrentInstitutions } = await import('@/components/AuthorCuration/AuthorCurrentInstitutions.vue');

const url = (id) => `https://openalex.org/${id}`;
const inst = (n, name, lineage = [n]) => ({ id: url(`I${n}`), display_name: name, lineage: lineage.map((x) => url(`I${x}`)) });
const edit = (id, action, n, status = 'pending', created = '2026-12-31T10:00:00Z') =>
  ({ id, action, status, created, entity: 'authors', entity_id: url('A1'), property: 'current_institutions', value: url(`I${n}`) });
const said = () => store.commit.mock.calls.filter(([m]) => m === 'snackbar').map(([, text]) => text);

describe('the line under the name', () => {
  const shown = (...args) => currentInstitutionRows(...args).map((r) => [r.name, r.pending, r.curationId]);

  it('is what the API serves; no key and an empty list are nothing', () => {
    expect(currentInstitutionRows(undefined, [])).toEqual([]);
    expect(currentInstitutionRows([], [])).toEqual([]);
    expect(shown([inst(1, 'One'), inst(2, 'Two')], [])).toEqual([['One', null, null], ['Two', null, null]]);
  });

  it('an added one waits after the served ones; one being removed stays, marked', () => {
    expect(shown([inst(1, 'One')], [edit('c1', 'remove', 1), edit('c2', 'add', 2)], { I2: 'Two' }))
      .toEqual([['One', 'remove', 'c1'], ['Two', 'add', 'c2']]);
  });

  it('only the newest edit of an institution counts, and only while it waits', () => {
    const later = '2026-12-31T11:00:00Z';
    expect(shown([], [edit('c1', 'add', 2), edit('c2', 'remove', 2, 'pending', later)])).toEqual([]);
    expect(shown([inst(1, 'One')], [edit('c1', 'remove', 1), edit('c2', 'add', 1, 'pending', later)])).toEqual([['One', null, null]]);
    expect(shown([inst(1, 'One')], [edit('c1', 'remove', 1, 'superseded')])).toEqual([['One', null, null]]);
    expect(shown([], [edit('c1', 'add', 2, 'timed_out')], {})).toEqual([['I2', 'add', 'c1']]);
  });
});

describe("a Member's curator chooses among their own institutions", () => {
  const org = { id: 'I1', name: 'Uni', reseedIds: ['I9'] };
  it('their own first, then those under it on the profile, nobody else\'s', () => {
    const lastKnown = [inst(1, 'Uni'), inst(5, 'Uni Hospital', [5, 1]), inst(90, 'Campus', [90, 9]), inst(7, 'Elsewhere')];
    expect(organizationChoices(org, lastKnown)).toEqual([
      { id: 'I1', name: 'Uni' }, { id: 'I5', name: 'Uni Hospital' }, { id: 'I90', name: 'Campus' }]);
    expect(organizationChoices(null, lastKnown)).toEqual([]);
  });
});

describe('editing', () => {
  let author;
  let mode;
  const flush = async () => { await nextTick(); await new Promise((r) => setTimeout(r)); };
  const start = async (who, current, curations = []) => {
    author = ref({ id: url('A1'), current_institutions: current, last_known_institutions: [inst(1, 'Uni')] });
    mode = ref(who);
    dispatch.mockImplementation(async (name) => (name === 'user/fetchProfileCurations' ? curations : undefined));
    const curation = effectScope().run(() => useCurrentInstitutionsCuration({ author, mode }));
    await flush();
    return curation;
  };
  const answer = (result) => dispatch.mockImplementation(async () => result);

  beforeEach(() => {
    dispatch.mockReset();
    store.commit.mockReset();
    axios.get.mockReset();
    axios.get.mockImplementation(async (u) => {
      if (u.includes('/organizations/org1')) return { data: { openalex_id: url('I1') } };
      if (u.includes('/institutions/I1?')) {
        return { data: { display_name: 'Uni', associated_institutions: [{ id: url('I9'), relationship: 'child' }, { id: url('I8'), relationship: 'related' }] } };
      }
      return { data: { results: [{ id: url('I2'), display_name: 'Two' }] } };
    });
  });

  it('a visitor asks for nothing and may do nothing', async () => {
    const c = await start(null, [inst(1, 'One')]);
    expect(dispatch).not.toHaveBeenCalled();
    expect(axios.get).not.toHaveBeenCalled();
    expect(c.mayRemove(c.rows.value[0])).toBe(false);
    expect(c.choices.value).toEqual([]);
  });

  it('an addition posts one curation and waits under the name; undoing deletes that curation', async () => {
    const c = await start('owner', []);
    answer({ rows: [edit('c1', 'add', 2)], skipped: [], errors: [] });
    expect(await c.add({ id: 'I2', name: 'Two' })).toBe(true);
    expect(dispatch).toHaveBeenLastCalledWith('user/submitAuthorCurations', [
      { entity: 'authors', entity_id: url('A1'), property: 'current_institutions', action: 'add', value: url('I2') }]);
    expect(c.rows.value).toMatchObject([{ name: 'Two', pending: 'add' }]);
    expect(said()).toEqual(['Added Two. The profile changes the next day.']);
    answer([]);
    await c.undo(c.rows.value[0]);
    expect(dispatch).toHaveBeenCalledWith('user/deleteAuthorCuration', 'c1');
    expect(c.rows.value).toEqual([]);
  });

  it('after a reload a waiting addition gets its name back', async () => {
    const c = await start('owner', [], [edit('c1', 'add', 2)]);
    expect(c.rows.value).toMatchObject([{ id: 'I2', name: 'Two', pending: 'add' }]);
  });

  it('a removal waits too; choosing the same institution again undoes it instead of posting', async () => {
    const c = await start('owner', [inst(1, 'One')]);
    answer({ rows: [edit('c1', 'remove', 1)], skipped: [], errors: [] });
    await c.remove(c.rows.value[0]);
    expect(c.rows.value).toMatchObject([{ name: 'One', pending: 'remove' }]);
    await c.add({ id: 'I1', name: 'One' });
    expect(dispatch).toHaveBeenLastCalledWith('user/deleteAuthorCuration', 'c1');
    expect(c.rows.value).toMatchObject([{ name: 'One', pending: null }]);
  });

  it("a refusal shows in users-api's words and changes nothing", async () => {
    const c = await start('owner', []);
    answer({ rows: [], skipped: [], errors: [{ error: 'At most 10 current institutions.' }] });
    expect(await c.add({ id: 'I2', name: 'Two' })).toBe(false);
    answer({ rows: [], skipped: [{ reason: 'Already so.' }], errors: [] });
    await c.add({ id: 'I2', name: 'Two' });
    dispatch.mockRejectedValue(new Error('Daily limit.'));
    await c.add({ id: 'I2', name: 'Two' });
    expect(said()).toEqual(['At most 10 current institutions.', 'Already so.', 'Daily limit.']);
    expect(c.rows.value).toEqual([]);
  });

  it("a refused undo keeps the edit and says why", async () => {
    const c = await start('organization', [], [edit('c1', 'add', 2)]);
    dispatch.mockRejectedValue({ response: { data: { message: 'Only they can undo it.' } } });
    await c.undo(c.rows.value[0]);
    expect(said()).toEqual(['Only they can undo it.']);
    expect(c.rows.value).toHaveLength(1);
  });

  it("a Member's curator is offered their institution, and may remove only it", async () => {
    const c = await start('organization', [inst(7, 'Elsewhere')]);
    expect(c.choices.value).toEqual([{ id: 'I1', name: 'Uni' }]);
    expect(c.mayRemove(c.rows.value[0])).toBe(false);
    author.value = { ...author.value, current_institutions: [inst(1, 'Uni'), inst(90, 'Campus', [90, 9]), inst(80, 'Related', [80, 8])] };
    expect(c.choices.value).toEqual([]);
    expect(c.rows.value.map(c.mayRemove)).toEqual([true, true, false]);
  });

  it('for someone who has moved on, their old institution may only take itself off', async () => {
    const c = await start('former', [inst(1, 'Uni'), inst(7, 'Elsewhere')]);
    expect(c.choices.value).toEqual([]);
    expect(c.rows.value.map(c.mayRemove)).toEqual([true, false]);
  });
});

describe('asking an author "Do you work at X now?"', () => {
  const OLD = '2026-12-30T10:00:00Z';
  let mode;
  let scope;
  const flush = async () => { await nextTick(); await new Promise((r) => setTimeout(r)); };
  const told = (id, name) => ({ needed: false, answer: { answer: 'institution', id, name }, suggestion: null });
  // `account`: what users-api says about the signed-in person's institution (an Error or a promise too).
  const open = async ({ account, current = [], curations = [], who = 'owner', wait = true }) => {
    dispatch.mockImplementation(async (name) => {
      if (name === 'user/fetchProfileCurations') return curations;
      if (name === 'user/fetchInstitutionAnswer') {
        if (account instanceof Error) throw account;
        return account;
      }
      return { rows: [edit('new', 'add', 3)], skipped: [], errors: [] };
    });
    mode = ref(who);
    scope = effectScope();
    const c = scope.run(() => useCurrentInstitutionsCuration({
      author: ref({ id: url('A1'), current_institutions: current }), mode }));
    if (wait) { await flush(); await flush(); }
    return c;
  };
  const asksAccount = () => dispatch.mock.calls.some(([name]) => name === 'user/fetchInstitutionAnswer');
  // The plain "Where do you work now?" button.
  const plain = (c) => { expect(c.ask.value).toBe(null); expect(c.looking.value).toBe(false); };

  beforeEach(() => {
    dispatch.mockReset();
    store.commit.mockReset();
    axios.get.mockReset();
    axios.get.mockImplementation(async (u) => {
      const id = /institutions\/(I\d+)\?/.exec(u)?.[1];
      const served = { I3: ['I3', 'Boston University'], I30: ['I3', 'Boston University'], I404: null, I5: ['I4389424196', 'Deleted Institution'] };
      if (!served[id]) throw new Error('404');
      return { data: { id: url(served[id][0]), display_name: served[id][1] } };
    });
  });

  it('about the one they told us, under the name we serve; it saves nothing by itself', async () => {
    const c = await open({ account: told('I3', 'An old name') });
    expect(c.ask.value).toEqual({ id: 'I3', name: 'Boston University' });
    expect(c.looking.value).toBe(false);
    expect(dispatch.mock.calls.map(([name]) => name).sort()).toEqual(['user/fetchInstitutionAnswer', 'user/fetchProfileCurations']);
  });

  it('or our guess, when they were never asked; a merged id becomes the one it was merged into', async () => {
    const c = await open({ account: { needed: false, answer: null, suggestion: { id: 'I30', name: 'BU Libraries', source: 'organization' } } });
    expect(c.ask.value).toEqual({ id: 'I3', name: 'Boston University' });
  });

  it('Yes posts the same addition as Save; then it waits under the name, and undoing it brings the question back', async () => {
    const c = await open({ account: told('I3', 'BU') });
    expect(await c.add(c.ask.value)).toBe(true);
    expect(dispatch).toHaveBeenLastCalledWith('user/submitAuthorCurations', [
      { entity: 'authors', entity_id: url('A1'), property: 'current_institutions', action: 'add', value: url('I3') }]);
    expect(c.rows.value).toMatchObject([{ name: 'Boston University', pending: 'add' }]);
    expect(c.ask.value).toBe(null);
    await c.undo(c.rows.value[0]);
    expect(c.ask.value).toEqual({ id: 'I3', name: 'Boston University' });
  });

  it('not again about one that came from their sign-up answer and that they just canceled', async () => {
    const fromAnswer = { ...edit('c1', 'add', 3), decided_by: 'account_answer' };
    for (const left of [[edit('c2', 'remove', 3)], null]) {  // users-api leaves a 'remove'; null: couldn't read them
      const curations = [fromAnswer];
      const c = await open({ account: told('I3', 'BU'), curations });
      expect(c.rows.value).toMatchObject([{ id: 'I3', pending: 'add' }]);
      const before = dispatch.getMockImplementation();
      dispatch.mockImplementation(async (name, ...rest) => (name === 'user/fetchProfileCurations' ? left : before(name, ...rest)));
      await c.undo(c.rows.value[0]);
      expect(c.rows.value).toEqual([]);
      plain(c);
    }
  });

  it('not when there is no institution on the account, whatever the reason', async () => {
    const guess = { id: 'I3', name: 'BU', source: 'email_domain' };
    plain(await open({ account: { needed: false, answer: null, suggestion: null } }));
    plain(await open({ account: { needed: false, answer: { answer: 'none', id: null, name: null }, suggestion: guess } }));
    plain(await open({ account: { needed: false, answer: { answer: 'not_listed', id: null, name: 'Tiny Lab' }, suggestion: guess } }));
  });

  it('not when a lookup fails, or finds only the deleted record', async () => {
    plain(await open({ account: new Error('503') }));
    plain(await open({ account: told('I404', 'Gone') }));
    plain(await open({ account: told('I5', 'Closed') }));
    plain(await open({ account: told('I3', 'BU'), curations: null }));  // can't tell whether they took it off
  });

  it('nor again about one they took off, whatever became of that edit', async () => {
    for (const status of ['pending', 'applied', 'superseded', 'not_applied', 'timed_out']) {
      plain(await open({ account: told('I3', 'BU'), curations: [edit('c1', 'add', 3, 'applied', OLD), edit('c2', 'remove', 3, status)] }));
    }
    // Taking another one off says nothing about this one.
    const c = await open({ account: told('I3', 'BU'), curations: [edit('c1', 'remove', 7, 'applied')] });
    expect(c.ask.value.id).toBe('I3');
  });

  it('nor while the profile has one, live or waiting', async () => {
    const live = await open({ account: told('I3', 'BU'), current: [inst(1, 'One')] });
    plain(live);
    expect(asksAccount()).toBe(false);
    plain(await open({ account: told('I3', 'BU'), curations: [edit('c1', 'add', 2)] }));
  });

  it('nobody but the owner', async () => {
    for (const who of [null, 'staff', 'organization', 'former']) {
      dispatch.mockClear();
      plain(await open({ account: told('I3', 'BU'), who }));
      expect(asksAccount()).toBe(false);
    }
  });

  it('as soon as a claim makes them the owner, without a reload', async () => {
    const c = await open({ account: told('I3', 'BU'), who: null });
    expect(c.ask.value).toBe(null);
    mode.value = 'owner';
    await flush();
    await flush();
    expect(c.ask.value).toEqual({ id: 'I3', name: 'Boston University' });
  });

  it('while loading it is neither the question nor the button; too slow is the button, for good', async () => {
    vi.useFakeTimers();
    try {
      let arrive;
      const c = await open({ account: new Promise((r) => { arrive = r; }), wait: false });
      await vi.advanceTimersByTimeAsync(3000);
      expect([c.ask.value, c.looking.value]).toEqual([null, true]);
      await vi.advanceTimersByTimeAsync(1500);
      plain(c);
      arrive(told('I3', 'BU'));
      await vi.advanceTimersByTimeAsync(100);
      plain(c);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('what the owner reads', () => {
  const VBtn = { props: ['loading'], render() { return h('button', this.$slots.default()); } };
  const VMenu = { render() { return h('div', this.$slots.activator({ props: { 'aria-haspopup': 'menu' } })); } };
  const read = async (state) => {
    composableSays = {
      rows: computed(() => []), choices: ref([]), ask: ref(null), looking: ref(false), busy: ref(''), mayRemove: () => true, ...state };
    const app = createSSRApp(AuthorCurrentInstitutions, { author: { id: url('A1') }, mode: 'owner' });
    app.component('VBtn', VBtn).component('VMenu', VMenu);
    app.config.warnHandler = () => {};
    const html = await renderToString(app);
    composableSays = null;
    return html;
  };
  const words = (html) => html.replace(/<!--.*?-->/g, '').replace(/<\/?(button|span)[^>]*>/g, '|').replace(/<[^>]*>/g, '').split('|').map((t) => t.trim()).filter(Boolean);

  it('the question and its two answers, as one named group', async () => {
    const html = await read({ ask: ref({ id: 'I3', name: 'Boston University' }) });
    expect(words(html)).toEqual(['Do you work at Boston University now?', 'Yes', 'Somewhere else']);
    const id = /aria-labelledby="([^"]+)"/.exec(html)[1];
    expect(html).toContain('role="group"');
    expect(html).toContain(`<span id="${id}"`);
  });

  it('or the plain button, hidden while we find out', async () => {
    const html = await read({});
    expect(words(html)).toEqual(['Where do you work now?']);
    expect(html).not.toContain('role="group"');
    expect(html).not.toContain('ci-looking');
    expect(await read({ looking: ref(true) })).toContain('ci-looking');
  });
});

describe('what a visitor reads', () => {
  const RouterLink = { props: ['to'], render() { return h('a', this.$slots.default()); } };
  const read = async (current) => {
    const app = createSSRApp(AuthorCurrentInstitutions, { author: { id: url('A1'), current_institutions: current } });
    app.component('RouterLink', RouterLink);
    app.config.warnHandler = () => {};  // Vuetify's components aren't registered here; a visitor sees none of them
    return (await renderToString(app)).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  };
  it('nothing, one, or two', async () => {
    expect(await read(undefined)).toBe('');
    expect(await read([])).toBe('');
    expect(await read([inst(1, 'One')])).toBe('Current institution:One');
    expect(await read([inst(1, 'One'), inst(2, 'Two')])).toBe('Current institutions:One,Two');
  });
});

describe('the curation lists', () => {
  it('say it in words, and never call it a rename', () => {
    const added = edit('c1', 'add', 2);
    const names = { [url('I2')]: { display_name: 'Boston University' } };
    expect(curationSentence(added, names)).toBe('Added Boston University as a current institution');
    expect(curationSentence({ ...added, action: 'remove' }, names)).toBe('Removed Boston University as a current institution');
    expect(curationSentence(added)).toBe('Added I2 as a current institution');
    expect(curationSentence({ ...added, property: 'display_name', action: 'replace' })).toBe('');
    expect(propertyLabel(added)).toBe('current institution');
    expect(curationDescriptor(added)).toMatchObject({ actionLabel: 'Add current institution', targetRef: { type: 'institution', id: url('I2') } });
    expect(curationDescriptor({ ...added, property: 'display_name', action: 'replace' }).actionLabel).toBe('Rename');
  });
});

describe('the facet, column and export', () => {
  it('are named like the API, next to the last known ones', async () => {
    const { facetConfigs } = await import('@/facetConfigs');
    const { resolveColumn, getColumnExportSpec } = await import('@/components/Results/Table/columnConfig');
    const byKey = Object.fromEntries(facetConfigs('authors').map((c) => [c.key, c]));
    expect(byKey['current_institutions.lineage'].displayName).toBe('current institution');
    expect(byKey['current_institutions.id'].displayName).toBe('exact current institution');
    expect(byKey['current_institutions.ror'].displayName).toBe('current institution ROR');
    expect(resolveColumn('authors', 'current_institutions.id').label).toBe('current institution');
    // An author the API serves no key for yet is a blank cell, not a crash.
    for (const key of ['current_institutions.id', 'current_institutions.ror']) {
      expect(resolveColumn('authors', key).extractFn({})).toEqual([]);
    }
    expect(getColumnExportSpec('authors', 'current_institutions.id'))
      .toEqual({ path: 'current_institutions.display_name', header: 'Current institution' });
    expect(getColumnExportSpec('authors', 'current_institutions.ror'))
      .toEqual({ path: 'current_institutions.ror', header: 'Current institution ROR' });
  });
});
