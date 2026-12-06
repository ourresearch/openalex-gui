// Public OpenAlex API reads for the funder view and Data health (oxjob #3033). Every number on those pages links to
// the query that reproduces it, so each helper also returns that query's URL.
import { api } from '@/api';
import { urlBase } from '@/apiConfig';

// The human-readable API URL for a query (no mailto or key), as the number's "show me" link.
export function apiQueryUrl(entity, params = {}) {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  return `${urlBase.api}/${entity}${qs ? `?${qs}` : ''}`;
}

// The search page for a works or awards filter, so a number opens the records it counts.
export function serpRoute(entity, filter) {
  return { name: 'Serp', params: { entityType: entity }, query: filter ? { filter } : {} };
}

// The API rate-limits bursts (about 10 requests a second); run queries through a small pool, retrying once.
export async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function withRetry(fn) {
  try {
    return await fn();
  } catch (e) {
    await new Promise((r) => setTimeout(r, 1200));
    return fn();
  }
}

// {count, url} for entity?filter=…
export async function countOf(entity, filter) {
  const url = apiQueryUrl(entity, { filter });
  try {
    const resp = await withRetry(() => api.get(entity, { filter, 'per-page': 1, select: 'id' }));
    return { count: resp?.meta?.count ?? null, url };
  } catch {
    return { count: null, url };
  }
}

// {groups:[{key, name, count}], url} for entity?filter=…&group_by=…
export async function groupsOf(entity, filter, groupBy) {
  const url = apiQueryUrl(entity, { filter, group_by: groupBy });
  try {
    const resp = await withRetry(() => api.get(entity, { filter, group_by: groupBy, 'per-page': 200 }));
    const groups = (resp?.group_by || []).map((g) => ({ key: g.key, name: g.key_display_name ?? g.key, count: g.count }));
    return { groups, url };
  } catch {
    return { groups: [], url, failed: true };
  }
}

// Up to `max` records of a list query, by cursor. {results, count, url}.
export async function listOf(entity, params, { max = 200 } = {}) {
  const url = apiQueryUrl(entity, { filter: params.filter, search: params.search, sort: params.sort });
  const results = [];
  let cursor = '*';
  let count = 0;
  try {
    while (cursor && results.length < max) {
      const perPage = Math.min(100, max - results.length);
      const resp = await withRetry(() => api.get(entity, { ...params, 'per-page': perPage, cursor }));
      results.push(...(resp?.results || []));
      count = resp?.meta?.count ?? count;
      cursor = resp?.meta?.next_cursor;
      if (!resp?.results?.length) break;
    }
  } catch {
    // keep what came back
  }
  return { results, count, url };
}

// "1,234" or "—"
export const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('en-US'));
export const pct = (part, whole) => (whole ? Math.round((1000 * part) / whole) / 10 : null);
export const fmtPct = (p) => (p === null || p === undefined ? '—' : `${p}%`);
