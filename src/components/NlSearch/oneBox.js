// The one search box (oxjob #1660), behind `one_box`: the ordinary search runs at once, as always, and beside it a
// small model says whether the text was a question. Only then does the chat step in (OneBoxSerp.vue).
import axios from 'axios';
import { axiosConfig, urlBase } from '@/apiConfig';
import { waitForUiToken } from '@/uiProvenance';

/** The server answers "search" itself after 2 s; past this, nobody is waiting for the chat any more. */
export const SORT_WAIT_MS = 3000;
/** The sorter takes only the website's own token, which lands a moment after the site opens. */
export const TOKEN_WAIT_MS = 3000;
/** A question older than this is from a page the person has left. */
export const FRESH_MS = 5000;

/** 'search' | 'ask' | 'help'. Never throws: no answer is a search. */
export async function sortText(text) {
  if (!text || text.length > 1000) return 'search';
  try {
    if (!await waitForUiToken(TOKEN_WAIT_MS)) return 'search';
    const { data } = await axios.post(`${urlBase.api}/query/sort`, { text }, { ...axiosConfig(), timeout: SORT_WAIT_MS });
    return data?.route === 'ask' || data?.route === 'help' ? data.route : 'search';
  } catch (e) {
    return 'search';
  }
}

let latest = 0;
/** Called as the search is sent: if it was a question, leaves it in the store for the results page. */
export async function sortBeside(store, typed) {
  const mine = ++latest;
  const text = String(typed || '').trim();
  store.commit('setBoxQuestion', null);
  const route = await sortText(text);
  // another search since: that one decides
  if (mine === latest && route !== 'search') store.commit('setBoxQuestion', { text, route, at: Date.now() });
}

let taken = null;
/** The question's text, once, while it's fresh; else null. It stays in the store until the next search. */
export function takeQuestion(q, now = Date.now()) {
  if (!q?.text || q === taken || now - q.at >= FRESH_MS) return null;
  taken = q;
  return q.text;
}
