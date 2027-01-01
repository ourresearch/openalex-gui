import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import axios from 'axios';
import { axiosConfig, urlBase } from '@/apiConfig';
import { shortInstitutionId } from '@/components/User/institutionAnswer.js';
import { CURRENT_INSTITUTIONS, isOpenCuration } from '@/composables/useCurationDescriptor';
import { currentInstitutionRows, institutionToAsk, inOrganization, organizationChoices } from '@/currentInstitutions';

const DELETED_INSTITUTION = 'I4389424196';  // the record that stands in for deleted ones; users-api refuses it
const ASK_WAIT_MS = 4000;
const fullId = (id) => `https://openalex.org/${id}`;

/**
 * Adding and removing an author's current institutions (oxjob #4071).
 *
 * `author`: the profile as the API serves it. `mode`: who is looking, 'owner', 'organization' (a Member's curator),
 * 'former' (the same for someone whose papers now place them elsewhere: removing only), 'staff' (a site curator) or null
 * (may not edit). users-api holds the rules and applies them to every edit; the page
 * only offers what they allow, and shows a refusal in users-api's words.
 */
export function useCurrentInstitutionsCuration({ author, mode }) {
  const store = useStore();
  const curations = ref([]);
  const names = ref({});           // {short id: name}, for an addition that waits: its curation carries only the id
  const organization = ref(null);  // {id, name, reseedIds}, in organization mode
  const account = ref(null);       // {id, name}, the institution on the owner's own account, to ask them about
  const looking = ref(false);      // finding out whether there is one to ask about
  const busy = ref('');            // the institution being saved or undone

  const authorId = computed(() => author.value?.id || '');
  const rows = computed(() => currentInstitutionRows(
    author.value?.[CURRENT_INSTITUTIONS], mode.value ? curations.value : [], names.value));
  const mayRemove = (row) => !!mode.value && !row.pending
    && (!['organization', 'former'].includes(mode.value) || inOrganization(organization.value, row.lineage));
  const choices = computed(() => {
    if (mode.value !== 'organization') return [];
    const shown = new Set(rows.value.map((r) => r.id));
    return organizationChoices(organization.value, author.value?.last_known_institutions).filter((c) => !shown.has(c.id));
  });

  const ask = computed(() => (mode.value === 'owner' ? institutionToAsk(account.value, rows.value, curations.value) : null));

  // What the person told us (oxjob #4031), else our guess from their organization or email; nothing when they said they
  // have none, or that we don't list it. Named as we serve it now: a guess carries another name, or a merged id.
  async function fetchAccountInstitution() {
    try {
      const { answer, suggestion } = await store.dispatch('user/fetchInstitutionAnswer');
      const id = (answer || suggestion)?.id;
      if (!id) return null;
      const { data } = await axios.get(`${urlBase.api}/institutions/${id}?select=id,display_name`, axiosConfig());
      const live = shortInstitutionId(data.id);
      return live && live !== DELETED_INSTITUTION && data.display_name ? { id: live, name: data.display_name } : null;
    } catch (e) {
      console.warn('account institution unavailable', e?.message);
      return null;
    }
  }

  async function nameThePending() {
    const missing = curations.value
      .filter((c) => c.action === 'add' && isOpenCuration(c))
      .map((c) => shortInstitutionId(c.value))
      .filter((id) => id && !names.value[id]);
    if (!missing.length) return;
    try {
      const resp = await axios.get(
        `${urlBase.api}/institutions?filter=ids.openalex:${[...new Set(missing)].join('|')}&select=id,display_name&per_page=100`,
        axiosConfig());
      const found = (resp.data?.results || []).map((i) => [shortInstitutionId(i.id), i.display_name]);
      names.value = { ...names.value, ...Object.fromEntries(found) };
    } catch (e) {
      console.warn('institution names unavailable', e?.message);  // the row shows the id
    }
  }

  // The organization's own institution, and those outside its lineage that count as its own (a university system's
  // campuses, an institution it absorbed), as on Settings > Affiliations.
  async function fetchOrganization() {
    const org = await axios.get(
      `${urlBase.userApi}/organizations/${store.getters['user/organizationId']}`, axiosConfig({ userAuth: true }));
    const id = shortInstitutionId(org.data?.openalex_id);
    if (!id) return null;
    const inst = await axios.get(
      `${urlBase.api}/institutions/${id}?select=id,display_name,associated_institutions`, axiosConfig());
    return {
      id,
      name: inst.data.display_name,
      reseedIds: (inst.data.associated_institutions || [])
        .filter((a) => ['child', 'predecessor'].includes(a.relationship))
        .map((a) => shortInstitutionId(a.id)),
    };
  }

  watch([authorId, mode], async ([id, who], _old, onCleanup) => {
    curations.value = [];
    account.value = null;
    looking.value = false;
    if (import.meta.server || !id || !who) return;
    let stale = false;
    let giveUp = null;
    onCleanup(() => { stale = true; clearTimeout(giveUp); });
    let institution = null;
    if (who === 'owner' && !author.value[CURRENT_INSTITUTIONS]?.length) {
      looking.value = true;
      // Too slow is a no: the plain button shows, and never turns into the question under someone's finger.
      giveUp = setTimeout(() => { looking.value = false; }, ASK_WAIT_MS);
      institution = fetchAccountInstitution();
    }
    if (['organization', 'former'].includes(who) && !organization.value) {
      fetchOrganization()
        .then((org) => { organization.value = org; })
        .catch((e) => console.warn('organization institution unavailable', e?.message));
    }
    const found = await store.dispatch('user/fetchProfileCurations', { authorId: id, property: CURRENT_INSTITUTIONS });
    if (stale) return;
    curations.value = found || [];
    nameThePending();
    if (!institution) return;
    // Without their edits we can't tell whether they took it off, so we don't ask.
    const known = found && await institution;
    if (stale || !looking.value) return;
    account.value = known;
    looking.value = false;
    clearTimeout(giveUp);
  }, { immediate: true });

  // One edit. True when it was saved; else the snackbar says why not, in users-api's words.
  async function submit(action, { id, name }) {
    const profile = authorId.value;
    busy.value = id;
    try {
      const { rows: saved, skipped, errors } = await store.dispatch('user/submitAuthorCurations', [{
        entity: 'authors', entity_id: profile, property: CURRENT_INSTITUTIONS, action, value: fullId(id),
      }]);
      if (!saved.length) {
        store.commit('snackbar', errors[0]?.error || skipped[0]?.reason || "Couldn't submit your change. Please try again.");
        return false;
      }
      names.value = { ...names.value, [id]: name };
      if (profile === authorId.value) curations.value = [...curations.value, ...saved];
      store.commit('snackbar', `${action === 'add' ? 'Added' : 'Removed'} ${name}. The profile changes the next day.`);
      return true;
    } catch (e) {
      store.commit('snackbar', e.message);
      return false;
    } finally {
      busy.value = '';
    }
  }

  async function undo(row) {
    busy.value = row.id;
    try {
      const profile = authorId.value;
      await store.dispatch('user/deleteAuthorCuration', row.curationId);
      let left = curations.value;
      if (row.pending === 'add') {
        // Canceling one that came from their sign-up answer leaves a 'remove' in its place, and then we don't ask about
        // it. If we can't tell, we don't ask either.
        left = await store.dispatch('user/fetchProfileCurations', { authorId: profile, property: CURRENT_INSTITUTIONS });
      }
      if (profile === authorId.value) {
        if (!left) account.value = null;
        curations.value = (left || curations.value).filter((c) => c.id !== row.curationId);
      }
      store.commit('snackbar', row.pending === 'add' ? 'Addition canceled.' : 'Removal canceled.');
    } catch (e) {
      store.commit('snackbar', e?.response?.data?.message || "Couldn't cancel. Please try again.");
    } finally {
      busy.value = '';
    }
  }

  // Choosing one that is already there is not an error: put back one whose removal waits, else say so.
  async function add(institution) {
    const row = rows.value.find((r) => r.id === institution.id);
    if (row?.pending === 'remove') {
      await undo(row);
      return true;
    }
    if (row) {
      store.commit('snackbar', `${row.name} is already a current institution on this profile.`);
      return false;
    }
    return submit('add', institution);
  }

  return { rows, choices, ask, looking, busy, mayRemove, add, remove: (row) => submit('remove', row), undo };
}
