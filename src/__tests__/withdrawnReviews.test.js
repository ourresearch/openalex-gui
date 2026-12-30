// oxjob #2481: a work keeps a one-line note, with the date, when an AI review of it is withdrawn.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';

vi.mock('@/withdrawnAiReviews.json', () => ({ default: {
  '2027-01-04': ['W2741809807', 'W7'],
  '2026-12-30': ['W7', 'W70'],
} }));
// Same stub as entityNewDoiRow.test.js: the real rows pull in the whole app.
vi.mock('@/components/Entity/EntityDatumRow.vue', async () => {
  const { h: hh } = await import('vue');
  return { default: { name: 'EntityDatumRow', props: ['filterKey', 'data', 'type', 'showMissing'], render() { return hh('div', `[row ${this.filterKey}]`); } } };
});
vi.mock('@/components/Entity/WorkReviews.vue', async () => {
  const { h: hh } = await import('vue');
  return { __esModule: true, default: { name: 'WorkReviews', props: ['work'], render() { return hh('div', '[reviews]'); } } };
});
const { withdrawnReviewNote } = await import('@/withdrawnReviews');
const { default: EntityNew } = await import('@/components/Entity/EntityNew.vue');

const work = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assistantPages/fixtures/works-W2741809807.json'), 'utf8'));
const page = async (data) => (await renderToString(createSSRApp({ render: () => h(EntityNew, { data, type: 'works' }) })))
  .replace(/<!--.*?-->/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('withdrawn AI reviews (#2481)', () => {
  it('says so with the date, and the last date when there were several', () => {
    expect(withdrawnReviewNote({ id: 'https://openalex.org/W70' })).toBe('An AI review of this work was withdrawn on December 30, 2026.');
    expect(withdrawnReviewNote({ id: 'W7' })).toBe('2 AI reviews of this work were withdrawn, the last on January 4, 2027.');
    for (const w of [{ id: 'W700' }, {}, null]) expect(withdrawnReviewNote(w)).toBe(null);
  });

  it('shows on the work page when no review is left, and beside the reviews that are', async () => {
    const note = 'An AI review of this work was withdrawn on January 4, 2027.';
    const none = await page({ ...work, reviewed_by_count: 0 });
    expect(none).toContain(note);
    expect(none).not.toContain('[reviews]');
    expect(await page({ ...work, reviewed_by_count: 3 })).toMatch(/\[reviews\]\s+An AI review of this work was withdrawn/);
    expect(await page({ ...work, id: 'https://openalex.org/W1', reviewed_by_count: 0 })).not.toContain('withdrawn');
  });

  it('the file holds days and work ids', () => {
    const real = JSON.parse(fs.readFileSync('src/withdrawnAiReviews.json', 'utf8'));
    for (const [day, ids] of Object.entries(real)) {
      expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ids.every((id) => /^W\d+$/.test(id))).toBe(true);
    }
  });
});
