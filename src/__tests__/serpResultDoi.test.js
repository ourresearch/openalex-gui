// oxjob #2399 (ZD 6553): each works row in the results list ends with the work's DOI, in grey, linked to
// doi.org, with a button that copies the bare DOI; works without a DOI and other entity types show none.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createStore } from 'vuex';
import { routerKey } from 'vue-router';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';
import { rowDoi, copyDoi } from '@/serpDoi';

// The app's router and store pull in every page (Nuxt's #app among them); the row gets its own store below.
vi.mock('@/router', () => ({
  default: { resolve: (t) => ({ href: t.path || `/${t.params.entityType}/${t.params.entityId}` }) },
}));
vi.mock('@/store', () => ({ default: {} }));
// The collections row is auth-gated and pulls in the user store; the row's own markup is what's checked here.
vi.mock('@/components/Collection/EntityCollectionsRow.vue', async () => {
  const { h: hh } = await import('vue');
  return { default: { name: 'EntityCollectionsRow', render: () => hh('span') } };
});
const { default: SerpResultsListItem } = await import('@/components/SerpResultsListItem.vue');

const FIXTURES = path.resolve(__dirname, '../../assistantPages/fixtures');
const work = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'works-W2741809807.json'), 'utf8'));
const author = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'authors-A5048491430.json'), 'utf8'));

const render = (result) => {
  const store = createStore({ getters: { entityType: () => 'works', 'selection/isSelected': () => () => false } });
  const app = createSSRApp({ render: () => h(SerpResultsListItem, { result }) });
  app.use(store).use(createVuetify({ components, directives }));
  app.provide(routerKey, { push: () => {} }); // useRouter(): only the citation-count click uses it
  return renderToString(app);
};
const text = (html) => html.replace(/<!--.*?-->/gs, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

describe('rowDoi (#2399)', () => {
  it('the bare DOI and its doi.org link', () => {
    expect(rowDoi(work)).toEqual({ doi: '10.7717/peerj.4375', href: 'https://doi.org/10.7717/peerj.4375' });
    expect(rowDoi({ doi: 'http://dx.doi.org/10.1000/ABC(1)' })).toEqual({ doi: '10.1000/ABC(1)', href: 'https://doi.org/10.1000/ABC(1)' });
  });
  it('null without a DOI', () => {
    expect(rowDoi({ doi: null })).toBeNull();
    expect(rowDoi({})).toBeNull();
    expect(rowDoi(null)).toBeNull();
    expect(rowDoi({ doi: 'https://example.org/paper' })).toBeNull();
  });
});

describe('copyDoi (#2399)', () => {
  it('copies the bare DOI and says so', async () => {
    const writeText = vi.fn().mockResolvedValue();
    const notify = vi.fn();
    expect(await copyDoi('10.7717/peerj.4375', { clipboard: { writeText }, notify })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('10.7717/peerj.4375');
    expect(notify).toHaveBeenCalledWith('DOI copied.');
  });
  it('a refused or missing clipboard says how to copy it by hand', async () => {
    const notify = vi.fn();
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    expect(await copyDoi('10.1/x', { clipboard: { writeText }, notify })).toBe(false);
    expect(await copyDoi('10.1/x', { clipboard: undefined, notify })).toBe(false);
    expect(notify).toHaveBeenNthCalledWith(1, { msg: "Couldn't copy the DOI. Select it and copy it.", color: 'error' });
    expect(notify).toHaveBeenCalledTimes(2);
  });
});

describe('SerpResultsListItem DOI (#2399)', () => {
  it('works: the DOI ends the meta line, linked to doi.org in grey, with a copy button', async () => {
    const html = await render(work);
    const t = text(html);
    expect(t).toMatch(/2018 · .+ · PeerJ · .*1,209 · 10\.7717\/peerj\.4375/);
    expect(html).toMatch(/<a href="https:\/\/doi\.org\/10\.7717\/peerj\.4375" target="_blank" rel="noopener" class="result-doi-link" style="color:rgba\(0,0,0,0\.6\) !important;"[^>]*>10\.7717\/peerj\.4375<\/a>/);
    expect(html).toContain('aria-label="Copy DOI 10.7717/peerj.4375"');
    expect(html).toContain('mdi-content-copy');
    // the title still opens the OpenAlex record, not the DOI
    expect(html).toMatch(/class="result-title[^"]*"[^>]*href="[^"]*W2741809807"|href="[^"]*W2741809807"[^>]*class="result-title/);
  });
  it('no DOI, no link or button, and the line is unchanged', async () => {
    const html = await render({ ...work, doi: null });
    expect(html).not.toContain('href="https://doi.org');
    expect(html).not.toContain('result-doi-link');
    expect(html).not.toContain('Copy DOI');
    expect(text(html)).toMatch(/PeerJ · .*1,209$/);
  });
  it('a work whose only fact is its DOI shows it with no leading separator', async () => {
    const html = await render({
      id: work.id, display_name: work.display_name, doi: work.doi,
      publication_year: null, authorships: [], primary_location: null, cited_by_count: 0,
    });
    expect(text(html)).toMatch(/Piwowar|state of OA/i); // title
    expect(html).toContain('class="result-doi-link"');
    expect(text(html)).not.toMatch(/· 10\.7717/);
  });
  it('other entity types show no DOI', async () => {
    const html = await render({ ...author, doi: 'https://doi.org/10.1/x' });
    expect(html).not.toContain('result-doi');
  });
});
