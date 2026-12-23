// Usage reports for subscribing organizations (oxjob #3827): what the site tells users-api, and what it doesn't.
import { describe, expect, it, beforeEach, vi } from 'vitest';
vi.mock('@/store', () => ({ default: { state: {}, dispatch: vi.fn() } }));
vi.mock('@/apiConfig', () => ({ urlBase: {}, axiosConfig: () => ({}) }));
import { createUsageCounter, RELOAD_MS } from '@/usageCounting';

const response = (value, { page = 1, ...extra } = {}) => ({
    meta: { page, x_query: { oqo: { get_rows: 'works', filter_rows: [{ column_id: 'fulltext.search', value }], ...extra } } },
});

describe('usageCounting', () => {
    let on, sent, clock, store, counter;
    const start = () => createUsageCounter({
        isOn: async () => on, send: async (body) => { sent.push(body); }, now: () => clock,
        memory: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    });
    beforeEach(() => { on = true; sent = []; clock = 1e12; store = {}; counter = start(); });

    it('says that there was a search, never what it was', async () => {
        await counter.noteSearch(response('a private topic'));
        expect(sent).toEqual([{ kind: 'search' }]);
        expect(JSON.stringify(store)).not.toContain('private');      // nor is it kept in the browser
    });

    it('a failed account check breaks nothing', async () => {
        const failing = createUsageCounter({ isOn: async () => { throw new Error('users-api is down'); }, send: async (b) => { sent.push(b); }, memory: {} });
        await expect(failing.noteSearch(response('bees'))).resolves.toBeUndefined();
        expect(sent).toEqual([]);
    });

    it('sends nothing for an account that is not counted', async () => {
        on = false;
        await counter.noteSearch(response('bees'));
        await counter.noteRecord('https://openalex.org/W1');
        expect(sent).toEqual([]);
    });

    it('paging, re-sorting and regrouping are the same search', async () => {
        await counter.noteSearch(response('bees'));
        clock += RELOAD_MS * 10;
        await counter.noteSearch(response('bees', { page: 2 }));
        await counter.noteSearch(response('bees', { sort_by: [{ column_id: 'cited_by_count' }] }));
        await counter.noteSearch(response('bees', { group_by: ['type'] }));
        expect(sent).toHaveLength(1);
        await counter.noteSearch(response('wasps'));
        expect(sent).toHaveLength(2);
    });

    it('a reload within 30 seconds does not count, even though the page starts over; later it does', async () => {
        await counter.noteSearch(response('bees'));
        clock += RELOAD_MS - 1;
        await start().noteSearch(response('bees'));
        expect(sent).toHaveLength(1);
        clock += RELOAD_MS + 1;
        await start().noteSearch(response('bees'));
        expect(sent).toHaveLength(2);
    });

    it('the same response shown again (Back from a record) is not a search', async () => {
        const resp = response('bees');
        await counter.noteSearch(resp);
        clock += RELOAD_MS * 5;
        await counter.noteSearch(resp);
        expect(sent).toHaveLength(1);
    });

    it('counts works by their id, once for the drawer and the page it expands to, and no other record', async () => {
        await counter.noteRecord('https://openalex.org/W123');
        await counter.noteRecord('w123');
        for (const id of ['https://openalex.org/A5', 'https://openalex.org/W12x', 'https://openalex.org/works', '', null, undefined]) {
            await counter.noteRecord(id);
        }
        expect(sent).toEqual([{ kind: 'work', item: 'W123' }]);
    });

    it('nothing breaks when there is no response, no storage or no answer', async () => {
        for (const resp of [null, undefined, {}, { meta: {} }]) await counter.noteSearch(resp);
        expect(sent).toEqual([]);
        const blocked = () => { throw new Error('blocked'); };
        const broken = createUsageCounter({ isOn: async () => true, send: blocked, memory: { getItem: blocked, setItem: blocked } });
        await expect(broken.noteSearch(response('bees'))).resolves.toBeUndefined();
    });
});
