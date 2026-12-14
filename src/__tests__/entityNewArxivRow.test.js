// oxjob #2177: work pages show the work's arXiv id as text, linked to arxiv.org, right after the DOI.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';

// Same stub as entityNewDoiRow.test.js: the real rows pull in the whole app.
vi.mock('@/components/Entity/EntityDatumRow.vue', async () => {
  const { h: hh } = await import('vue');
  return { default: { name: 'EntityDatumRow', props: ['filterKey', 'data', 'type', 'showMissing'], render() { return hh('div', `[row ${this.filterKey}]`); } } };
});
const { default: EntityNew } = await import('@/components/Entity/EntityNew.vue');

const work = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assistantPages/fixtures/works-W2741809807.json'), 'utf8'));
const withArxiv = (arxiv) => ({ ...work, ids: { ...work.ids, arxiv } });
const render = (props) => renderToString(createSSRApp({ render: () => h(EntityNew, props) }));
const text = (html) => html.replace(/<!--.*?-->/gs, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('EntityNew arXiv row (#2177)', () => {
  it('the bare arXiv id linked to arxiv.org, between the DOI and the authors', async () => {
    const html = await render({ data: withArxiv('https://arxiv.org/abs/0704.0028'), type: 'works' });
    expect(html).toMatch(/<a href="https:\/\/arxiv\.org\/abs\/0704\.0028" target="_blank">\s*0704\.0028/);
    const t = text(html);
    expect(t.indexOf('DOI:')).toBeLessThan(t.indexOf('arXiv ID: 0704.0028'));
    expect(t.indexOf('arXiv ID:')).toBeLessThan(t.indexOf('[row authorships.author.id]'));
  });
  it('an old-style id keeps its archive', async () => {
    expect(text(await render({ data: withArxiv('https://arxiv.org/abs/hep-th/9901001'), type: 'works' }))).toContain('arXiv ID: hep-th/9901001');
  });
  it('no row for a work without an arXiv id, without ids, or with a value that is no arxiv.org link', async () => {
    for (const data of [work, { ...work, ids: undefined }, withArxiv(null), withArxiv('javascript:alert(1)')]) {
      expect(text(await render({ data, type: 'works' }))).not.toContain('arXiv ID');
    }
  });
});
