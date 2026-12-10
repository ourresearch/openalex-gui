// Award page header links (oxjob #2933): "Read the proposal" from the API's
// `proposals` list, and the funder's own page.
import { describe, it, expect } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { awardLinkouts } from '@/awardLinkouts';
import AwardLinkouts from '@/components/AwardLinkouts.vue';
import { getFacetConfig } from '@/facetConfigUtils';

const proposal = (url, source = 'ogrants') => ({ url, work_id: null, source, asserted_by: 'reviewer' });

describe('awardLinkouts', () => {
  it('an award with no proposal and no funder page links nowhere', () => {
    for (const award of [undefined, null, {}, { proposals: [] }, { proposals: null }]) {
      expect(awardLinkouts(award)).toEqual({ proposals: [], funderPage: null, viaOgrants: false });
    }
  });

  it('keeps each proposal link once and drops anything that is not a web link', () => {
    const out = awardLinkouts({
      proposals: [proposal('https://a.org/p.pdf'), proposal('https://a.org/p.pdf'), proposal('javascript:alert(1)'), proposal(null)],
    });
    expect(out.proposals.map((p) => p.url)).toEqual(['https://a.org/p.pdf']);
    expect(out.viaOgrants).toBe(true);
  });

  it('credits Open Grants only for its own links', () => {
    expect(awardLinkouts({ proposals: [proposal('https://doi.org/10.5281/zenodo.1', 'datacite_proposal')] }).viaOgrants).toBe(false);
    expect(awardLinkouts({ proposals: [proposal('https://x.org/a.pdf', 'curated')] }).viaOgrants).toBe(false);
  });

  it("the funder's page is the landing page, else the award DOI", () => {
    expect(awardLinkouts({ landing_page_url: 'https://f.org/1', doi: 'https://doi.org/10.1/x' }).funderPage).toBe('https://f.org/1');
    expect(awardLinkouts({ landing_page_url: null, doi: 'https://doi.org/10.1/x' }).funderPage).toBe('https://doi.org/10.1/x');
  });
});

describe('AwardLinkouts', () => {
  const render = async (data) => {
    const app = createSSRApp({ render: () => h(AwardLinkouts, { data }) });
    const stub = (tag) => ({ render() { return h(tag, this.$attrs, this.$slots.default?.()); } });
    app.component('v-btn', stub('a'));
    app.component('v-icon', stub('i'));
    app.config.warnHandler = () => {};
    let err = null;
    app.config.errorHandler = (e) => { err = e; };
    const html = await renderToString(app);
    if (err) throw err;
    return html;
  };

  it('renders nothing for an award with no links, or no record yet', async () => {
    expect(await render({ proposals: [] })).toBe('<!---->');
    expect(await render(undefined)).toBe('<!---->');
  });

  it('one proposal reads "Read the proposal" and names Open Grants', async () => {
    const html = await render({ proposals: [proposal('https://a.org/p.pdf')] });
    expect(html).toContain('href="https://a.org/p.pdf"');
    expect(html).toContain('Read the proposal');
    expect(html).toContain('https://www.ogrants.org');
    expect(html).not.toContain("Funder's page");
  });

  it('two proposals are numbered', async () => {
    const html = await render({ proposals: [proposal('https://a.org/1.pdf'), proposal('https://a.org/2.pdf')] });
    expect(html).toContain('Read proposal 1');
    expect(html).toContain('Read proposal 2');
  });
});

describe('has_proposal facet', () => {
  it('awards can be filtered and grouped by it, read from the proposals list', () => {
    const config = getFacetConfig('awards', 'has_proposal');
    expect(config.type).toBe('boolean');
    expect(config.actions).toEqual(['filter', 'group_by']);
    expect(config.extractFn({ proposals: [proposal('https://a.org/p.pdf')] })).toBe(true);
    expect(config.extractFn({ proposals: [] })).toBe(false);
    expect(config.extractFn({})).toBe(false);
  });
});
