// openalex.org/changelog (oxjob #3133): what the pages, the server and the RSS feed share.
//
// An always-on agent writes the entries and pushes them to the Help Center repo as one JSON
// file; the server reads it (server/lib/changelog.ts) and serves it at /changelog.json. An
// entry: {slug, date, stage, area, records[], title, summary, details, corrections[], live_at}.
// summary and details are Markdown.
import { Marked } from 'marked';
import { SITE_URL } from './companyPages.mjs';

export const PAGE_SIZE = 20;

// The filters, in the order the page lists them. `key` is both the entry's field and the query parameter.
export const FACETS = [
  { key: 'stage', label: 'Launch stage', values: ['New', 'Changed', 'Deprecated'] },
  { key: 'area', label: 'Area', values: ['Data', 'Schema', 'API', 'Website', 'Connector'] },
  { key: 'records', label: 'Record type', values: ['Works', 'Authors', 'Institutions', 'Sources', 'Publishers', 'Funders', 'Awards', 'Topics'] },
];

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Raw HTML in the Markdown is shown as text, and only https links are links.
const markdown = new Marked({
  renderer: {
    html: ({ text }) => escapeHtml(text),
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      return /^https:\/\//.test(href) ? `<a href="${escapeHtml(href)}">${label}</a>` : label;
    },
    image: ({ text }) => escapeHtml(text || ''),
  },
});

export const toHtml = (md) => markdown.parse(md || '');
export const toInlineHtml = (md) => markdown.parseInline(md || '');
export const toPlain = (md) => (md || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '');

// UTC on both sides, so the server and the browser print the same day.
export const formatDate = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric',
});

// What a card shows: no details, so the list stays light.
// shortcut: every card goes to the browser, 0.33 KB each; send only the first page past ~350 entries.
export const toCard = ({ slug, date, stage, area, records, title, summary }) => ({ slug, date, stage, area, records, title, summary });

export function tagsOf(entry) {
  return FACETS.flatMap(({ key }) => [entry[key]].flat().filter(Boolean).map((value) => ({ key, value })));
}

// The filters and search in a URL query; values match in any case, unknown ones are ignored.
export function readQuery(query) {
  const picked = {};
  for (const { key, values } of FACETS) {
    const want = String(query[key] ?? '').toLowerCase();
    const value = values.find((v) => v.toLowerCase() === want);
    if (value) picked[key] = value;
  }
  const q = String(query.q ?? '').trim();
  return q ? { ...picked, q } : picked;
}

export const toQuery = (picked) => Object.fromEntries(
  Object.entries(picked).filter(([, v]) => v).map(([k, v]) => [k, k === 'q' ? v : v.toLowerCase()]),
);

export function filterEntries(entries, { q, ...picked }) {
  const words = (q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    if (!Object.entries(picked).every(([key, value]) => [e[key]].flat().includes(value))) return false;
    const text = `${e.title} ${e.summary}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

// What a page shows: every card, or one entry and the few before it. Null when there is no such entry.
export function pageFor(entries, slug, count = 8) {
  if (!slug) return { cards: entries.map(toCard) };
  const i = entries.findIndex((e) => e.slug === slug);
  return i < 0 ? null : { entry: entries[i], earlier: entries.slice(i + 1, i + 1 + count).map(toCard) };
}

export function rssXml(feed) {
  const items = feed.entries.slice(0, 50).map((e) => {
    const url = `${SITE_URL}/changelog/${e.slug}`;
    const body = [e.summary, ...(e.corrections || []).map((c) => `Correction, ${formatDate(c.date)}: ${c.text}`), e.details].join('\n\n');
    return `<item><title>${escapeHtml(e.title)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid>`
      + `<pubDate>${new Date(e.live_at).toUTCString()}</pubDate>`
      + tagsOf(e).map((t) => `<category>${escapeHtml(t.value)}</category>`).join('')
      + `<description>${escapeHtml(toHtml(body))}</description></item>`;
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>'
    + `<title>OpenAlex changelog</title><link>${SITE_URL}/changelog</link>`
    + '<description>New features and improvements across OpenAlex.</description><language>en</language>'
    + `<atom:link href="${SITE_URL}/changelog/rss.xml" rel="self" type="application/rss+xml"/>`
    + `${items.join('\n')}</channel></rss>\n`;
}
