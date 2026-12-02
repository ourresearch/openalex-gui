// oxjob #2755: the journal line reads citation_location (the location to cite) and falls back
// to primary_location (the best place to find the work); a location may have no link, and then
// nothing is rendered that points nowhere. The main button still opens primary_location's page.
import { describe, it, expect, vi } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createStore } from 'vuex';

vi.mock('@/components/Entity/EntityDatumRow.vue', async () => {
  const { h: hh } = await import('vue');
  return {
    default: {
      name: 'EntityDatumRow', props: ['filterKey', 'data', 'type', 'showMissing'],
      render() { return hh('div', `[${this.filterKey}=${this.data?.primary_location?.source?.display_name}]`); },
    },
  };
});
// @/url pulls in the app's router and, through it, every page
vi.mock('@/url', () => ({ url: {} }));
vi.mock('@/filters', () => ({ default: { prettyTitle: (s) => s, entityZoomHref: () => '/w', toPrecision: String } }));
vi.mock('vue-router', async (orig) => ({ ...(await orig()), useRouter: () => ({ push() {} }), useRoute: () => ({ query: {}, params: {} }) }));
vi.mock('@/components/Collection/EntityCollectionsRow.vue', async () => ({ default: { render: () => null } }));
vi.mock('@/components/WorkAuthorsString.vue', async () => ({ default: { render: () => null } }));

import { workJournal } from '@/workJournal.mjs';
import { trimWorkForList } from '@/ssr/recordRoutes';
import { recordHead } from '@/seo/recordHead.mjs';
import { reviewRows, reviewWorksParams } from '@/workReviews';
import WorkLinkouts from '@/components/WorkLinkouts.vue';
import LocationLinkouts from '@/components/LocationLinkouts.vue';
import EntityNew from '@/components/Entity/EntityNew.vue';
import SerpResultsListItem from '@/components/SerpResultsListItem.vue';
import DiscoverResultsItem from '@/components/Discover/DiscoverResultsItem.vue';

const PUBMED = { source: { id: 'https://openalex.org/S4306525036', display_name: 'PubMed' }, landing_page_url: 'https://pubmed.ncbi.nlm.nih.gov/2056', is_oa: false };
const JOURNAL = { source: { id: 'https://openalex.org/S2756166804', display_name: 'Annales' }, landing_page_url: null, pdf_url: null, is_oa: false, id: 'listing:pmid:2056' };
const WORK = {
  id: 'https://openalex.org/W2410216766', display_name: 'A Work', publication_year: 1975, authorships: [], cited_by_count: 0,
  primary_location: PUBMED, citation_location: JOURNAL, best_oa_location: null, locations: [PUBMED, JOURNAL], open_access: { is_oa: false },
};
const stubs = { 'v-btn': { inheritAttrs: false, props: ['href'], render() { return h('a', { href: this.href, class: 'btn' }, this.$slots.default?.()); } } };

async function render(component, props, { store } = {}) {
  const app = createSSRApp({ render: () => h(component, props) });
  for (const [name, c] of Object.entries(stubs)) app.component(name, c);
  for (const name of ['v-icon', 'v-tooltip', 'v-checkbox-btn', 'v-divider', 'router-link']) {
    app.component(name, { render() { return h('span', this.$slots.default?.({})); } });
  }
  if (store) app.use(store);
  return renderToString(app);
}

describe('workJournal', () => {
  it('reads citation_location, then primary_location, then nothing', () => {
    expect(workJournal(WORK)?.display_name).toBe('Annales');
    expect(workJournal({ ...WORK, citation_location: undefined })?.display_name).toBe('PubMed');
    expect(workJournal({ ...WORK, citation_location: null })?.display_name).toBe('PubMed');
    expect(workJournal({ ...WORK, citation_location: { source: null } })?.display_name).toBe('PubMed');
    expect(workJournal({ id: 'W1' })).toBeNull();
    expect(workJournal(null)).toBeNull();
  });
});

describe('journal line', () => {
  it('under a search result', async () => {
    const store = createStore({ getters: { entityType: () => 'works', 'selection/isSelected': () => () => false } });
    expect(await render(SerpResultsListItem, { result: WORK }, { store })).toContain('Annales');
    const html = await render(SerpResultsListItem, { result: { ...WORK, citation_location: undefined } }, { store });
    expect(html).toContain('PubMed');
    expect(html).not.toContain('Annales');
  });

  it('under a Discover result', async () => {
    const html = await render(DiscoverResultsItem, { result: { work: WORK } });
    expect(html).toContain('Annales');
  });

  it('on the work page: the Source row gets the source to cite, every other row the untouched work', async () => {
    const html = await render(EntityNew, { data: WORK, type: 'works' });
    expect(html).toContain('[primary_location.source.id=Annales]');
    expect(html).toContain('[publication_year=PubMed]');
    const old = await render(EntityNew, { data: { ...WORK, citation_location: undefined }, type: 'works' });
    expect(old).toContain('[primary_location.source.id=PubMed]');
  });

  it('in the page metadata: the description and the JSON-LD name the source to cite', () => {
    const head = recordHead('works', { ...WORK, type: 'article' });
    const json = JSON.stringify(head);
    expect(json).toContain('Annales');
    expect(json).not.toContain('PubMed');
    expect(JSON.stringify(recordHead('works', { ...WORK, type: 'article', citation_location: undefined }))).toContain('PubMed');
  });

  it('in a review row, which asks the API for it', () => {
    expect(reviewWorksParams(['W1']).select).toContain('citation_location');
    const [row] = reviewRows(['W2410216766'], { results: [WORK] });
    expect(row.meta).toBe('Annales, 1975');
  });

  it('the page list fetched for the server render carries it', () => {
    const t = trimWorkForList(WORK);
    expect(t.citation_location).toEqual({ source: { display_name: 'Annales' } });
    expect(trimWorkForList({ ...WORK, citation_location: null }).citation_location).toBeNull();
    expect(workJournal(t).display_name).toBe('Annales');
  });
});

describe('a location without a link', () => {
  const hrefs = (html) => [...html.matchAll(/<a\b([^>]*)>/g)].map((m) => (m[1].match(/href="([^"]*)"/) || [])[1]);

  it('the main button still opens the primary location, never the citation location', async () => {
    const html = await render(WorkLinkouts, { data: WORK });
    expect(hrefs(html)).toEqual(['https://pubmed.ncbi.nlm.nih.gov/2056']);
    expect(html).toContain('PubMed');
  });

  it('no button when the primary location has no link', async () => {
    const html = await render(WorkLinkouts, { data: { ...WORK, primary_location: { ...PUBMED, landing_page_url: null } } });
    expect(hrefs(html)).toEqual([]);
    for (const data of [{ ...WORK, primary_location: null }, { ...WORK, primary_location: { ...PUBMED, landing_page_url: '' } }]) {
      expect(hrefs(await render(WorkLinkouts, { data }))).toEqual([]);
    }
  });

  it('the location page shows no button for it, and shows the ones it has', async () => {
    expect(hrefs(await render(LocationLinkouts, { data: JOURNAL }))).toEqual([]);
    expect(hrefs(await render(LocationLinkouts, { data: PUBMED }))).toEqual(['https://pubmed.ncbi.nlm.nih.gov/2056']);
  });

  it("the work page's location card leaves the link rows out and keeps the source", async () => {
    const card = await render(EntityNew, { data: { ...JOURNAL, is_published: true, is_accepted: true }, type: 'locations' });
    expect(card).not.toContain('[landing_page_url');
    expect(card).not.toContain('[pdf_url');
    expect(card).toContain('[source_id');
    const linked = await render(EntityNew, { data: { ...PUBMED, id: 'pmid:2056' }, type: 'locations' });
    expect(linked).toContain('[landing_page_url');
  });
});
