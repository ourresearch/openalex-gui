// What the site says and asks about the works corpus, before and after the 9 Feb 2027 merge (oxjob #1437).
// Before: a plain works search is the core corpus. After: it is every work, and corpus= / include_xpac= / is_xpac:
// live on only in old links. Read at call time: `?preview=merged` turns the "after" on for one page.
import { WORKS_MERGED } from '@/mergedWorks.mjs';
import { hasBrowser } from '@/utils/env';

export const isPreviewQuery = (query) => query?.preview === 'merged';

export const previewMerged = () =>
  hasBrowser && new URLSearchParams(window.location.search).get('preview') === 'merged';

export const worksMerged = () => WORKS_MERGED || previewMerged();

// The corpus a query runs on when it names none; the API's echo leaves this one out.
export const defaultCorpus = () => (worksMerged() ? 'all' : 'core');

// The parameter for a lookup that must miss no work (curation lists and searches). Before the merge include_xpac
// brings back the parts of other works too; after it, include_parts does.
export const everyWorkParam = () => (worksMerged() ? 'include_parts' : 'include_xpac');

// The API addresses that take `preview`: the works list and its autocomplete, the OQL root, the OQL translator.
const TAKES_PREVIEW = /^\/(works|autocomplete\/works|query(\/.*)?)?$/;

// Ask the API for the numbers as they will be, when this page is a preview. Never adds it twice.
export function withPreview(url, apiBase) {
  if (!previewMerged() || !url?.startsWith(apiBase)) return url;
  const [path, search = ''] = url.slice(apiBase.length).split('?');
  if (!TAKES_PREVIEW.test(path || '/') || /(^|&)preview=/.test(search)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}preview=merged`;
}

/** Install on the app's axios. `apiBase` is urlBase.api. */
export function installPreview(axios, apiBase) {
  axios.interceptors.request.use((config) => {
    config.url = withPreview(config.url, apiBase);
    return config;
  });
}
