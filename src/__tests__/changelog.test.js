// oxjob #3133: the changelog's shared logic (filters, Markdown, RSS) and the server's feed reader.
import { describe, it, expect, vi } from 'vitest';
import { filterEntries, formatDate, pageFor, readQuery, searchText, tagsOf, toCard, toHtml, toQuery } from '@/changelog.mjs';
import { createFeedReader } from '../../server/lib/changelog.ts';

const entry = (over) => ({
  slug: 'a', date: '2026-12-18', stage: 'New', area: 'Schema', records: ['Works', 'Sources'], title: 'Find books by ISBN',
  summary: 'You can now filter on `ids.isbn`.', details: 'More.', corrections: [], live_at: '2026-12-18T15:00:00-06:00', ...over,
});
const entries = [entry(), entry({ slug: 'b', stage: '', area: 'Data', records: [], title: 'Fix for R&D <funders>' }), entry({ slug: 'c' })];

describe('changelog filters', () => {
  it('reads known values in any case and ignores the rest', () => {
    expect(readQuery({ stage: 'new', area: 'nope', records: 'Works', q: ' isbn ' })).toEqual({ stage: 'New', records: 'Works', q: 'isbn' });
    expect(toQuery({ stage: 'New', area: '', q: 'ISBN' })).toEqual({ stage: 'new', q: 'ISBN' });
  });

  it('matches single and list fields, and every search word', () => {
    expect(filterEntries(entries, { stage: 'New', records: 'Sources' }).map((e) => e.slug)).toEqual(['a', 'c']);
    expect(filterEntries(entries, { q: 'fix FUNDERS' }).map((e) => e.slug)).toEqual(['b']);
    expect(filterEntries(entries, {})).toHaveLength(3);
  });

  it('searches whole entries once their text is loaded', () => {
    const withDetails = [entry({ slug: 'm', details: 'About 17 million duplicate works were **merged**.' }), entry({ slug: 'n' })];
    expect(filterEntries(withDetails, { q: 'merged' })).toHaveLength(0);
    const texts = Object.fromEntries(withDetails.map((e) => [e.slug, searchText(e)]));
    expect(filterEntries(withDetails, { q: 'merged' }, texts).map((e) => e.slug)).toEqual(['m']);
  });

  it('lists the stage first and skips an empty one', () => {
    expect(tagsOf(entries[0]).map((t) => t.value)).toEqual(['New', 'Schema', 'Works', 'Sources']);
    expect(tagsOf(entries[1]).map((t) => t.value)).toEqual(['Data']);
  });
});

describe('changelog entries', () => {
  it('finds an entry and the ones before it', () => {
    expect(pageFor(entries, 'a', 1)).toEqual({ entry: entries[0], earlier: [toCard(entries[1])] });
    expect(pageFor(entries, 'zzz')).toBeNull();
    expect(pageFor(entries).cards).toHaveLength(3);
    expect(toCard(entries[0])).not.toHaveProperty('details');
  });

  it('prints the calendar day whatever the time zone', () => {
    expect(formatDate('2026-12-01')).toBe('Dec 1, 2026');
  });

  it('escapes raw HTML and drops links that are not https', () => {
    const html = toHtml('<img src=x onerror=alert(1)>\n\n[a](javascript:alert(1)) [b](https://help.openalex.org/)');
    expect(html).not.toMatch(/<img|javascript:/);
    expect(html).toContain('<a href="https://help.openalex.org/">b</a>');
  });
});

describe('changelog feed reader', () => {
  it('serves the last good copy when a read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let time = 0;
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entries }) })
      .mockRejectedValue(new Error('down'));
    const get = createFeedReader({ url: 'x', fetcher, now: () => time });
    expect((await get()).entries).toHaveLength(3);
    await get();
    expect(fetcher).toHaveBeenCalledTimes(1);
    time = 6 * 60_000;
    expect((await get()).entries).toHaveLength(3);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('never shows a copy older than five minutes before trying a new read', async () => {
    let time = 0;
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entries }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entries: entries.slice(1) }) });
    const get = createFeedReader({ url: 'x', fetcher, now: () => time });
    expect((await get()).entries).toHaveLength(3);
    time = 4 * 60_000;
    expect((await get()).entries).toHaveLength(3);
    time = 5 * 60_000;
    expect((await get()).entries).toHaveLength(2);
  });

  it('answers null when nothing was ever read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await createFeedReader({ url: 'x', fetcher: async () => ({ ok: false, status: 500 }) })()).toBeNull();
  });
});
