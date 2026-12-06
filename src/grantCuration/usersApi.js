// users-api calls for grant curation and the funder portal (oxjob #3033). Shapes: CONTRACT.md §2–§5 in the job folder.
// Curation writes go through the store's submitAuthorCurations, which already folds the single and 207 shapes into
// {rows, skipped, errors}.
import axios from 'axios';
import store from '@/store';
import { urlBase, axiosConfig } from '@/apiConfig';

const auth = () => axiosConfig({ userAuth: true });
const base = () => urlBase.userApi;

// A users-api refusal as one readable message. 403 {"error":"beta"} means the account isn't in the beta.
export function errorMessage(e, fallback = "Couldn't save your change. Please try again.") {
  const data = e?.response?.data;
  if (e?.response?.status === 403 && data?.error === 'beta') return 'This is in a closed beta for now.';
  return data?.message || (typeof data?.error === 'string' && data.error !== true ? data.error : '') || e?.message || fallback;
}

// POST /curations with one row or many. Returns {rows, skipped, errors}; throws on a request-level failure.
export function postCurations(items) {
  return store.dispatch('user/submitAuthorCurations', items);
}

// One row; throws with the per-item error if users-api refused it. Returns the row, or null when it was a no-op.
export async function postCuration(item) {
  const { rows, skipped, errors } = await postCurations(item);
  if (errors.length) throw new Error(errors[0].error || "Couldn't save your change.");
  if (!rows.length && skipped.length) return { skipped: true, reason: skipped[0].reason };
  return rows[0] || null;
}

// GET /curations, every page up to maxPages (newest first). params: entity, user_id, value, q, scope, status, watch.
export async function listCurations(params = {}, { maxPages = 10, perPage = 100 } = {}) {
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const resp = await axios.get(`${base()}/curations`, { ...auth(), params: { ...params, per_page: perPage, page } });
    const results = resp.data?.results || [];
    all.push(...results);
    const totalPages = resp.data?.meta?.total_pages || 1;
    if (page >= totalPages || results.length < perPage) break;
  }
  return all;
}

// The signed-in person's own rows on one entity type (authors: awards, reported_awards, award_reviews).
export function myCurations(entity) {
  return listCurations({ entity, user_id: store.state.user.id });
}

// --- organizations (§2, §7) ---
export async function getOrganization(orgId) {
  const resp = await axios.get(`${base()}/organizations/${orgId}`, auth());
  return resp.data;
}

export async function patchOrganization(orgId, body) {
  const resp = await axios.patch(`${base()}/organizations/${orgId}`, body, auth());
  return resp.data;
}

export async function patchFunderPolicy(orgId, policy) {
  const resp = await axios.patch(`${base()}/organizations/${orgId}/funder-policy`, policy, auth());
  return resp.data;
}

// --- funder uploads (§4) ---
export async function createFunderUpload({ file, kind, funder }) {
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  form.append('funder', funder);
  const resp = await axios.post(`${base()}/funder-uploads`, form, auth());
  return resp.data;
}

export async function patchFunderUpload(id, body) {
  const resp = await axios.patch(`${base()}/funder-uploads/${id}`, body, auth());
  return resp.data;
}

export async function agreeFunderUpload(id, body) {
  const resp = await axios.post(`${base()}/funder-uploads/${id}/agree`, body, auth());
  return resp.data;
}

export async function listFunderUploads(funder) {
  const resp = await axios.get(`${base()}/funder-uploads`, { ...auth(), params: { funder } });
  return Array.isArray(resp.data) ? resp.data : (resp.data?.results || []);
}

// --- private funder reads (§5); `funder` is a short id (F123) ---
export async function getFunderReporting(funder) {
  const resp = await axios.get(`${base()}/funders/${funder}/reporting`, auth());
  return resp.data;
}

export async function getFunderInbox(funder) {
  const resp = await axios.get(`${base()}/funders/${funder}/inbox`, auth());
  return resp.data;
}

export async function getLinkSources(funder, { award, work } = {}) {
  const resp = await axios.get(`${base()}/funders/${funder}/link-sources`, { ...auth(), params: { award, work } });
  return resp.data;
}

// Reminders to awardees (§7): the endpoint exists, sending stays off until users-api says reminders_enabled.
export async function sendReminders(funder, body) {
  const resp = await axios.post(`${base()}/funders/${funder}/reminders`, body, auth());
  return resp.data;
}

// --- public (§6): the nightly data-health export, no auth. Null when users-api has none for this funder. ---
export async function getFunderDataHealth(funder) {
  try {
    const resp = await axios.get(`${base()}/funders/${funder}/data-health`);
    return resp.data && typeof resp.data === 'object' ? resp.data : null;
  } catch {
    return null;
  }
}
