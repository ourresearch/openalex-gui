import { ref, watch } from 'vue';
import axios from 'axios';
import { useStore } from 'vuex';
import { axiosConfig, urlBase } from '@/apiConfig';

/**
 * May the signed-in person fix this author profile for their organization (oxjob #2114)? A member institution's
 * owners and curators may, for people whose last known institution is theirs. users-api holds that rule and applies it
 * again to every edit; the page only asks, so the two can't disagree. Asked only for owners and curators, in the
 * browser: nobody else gets a yes, and the server render doesn't know who is signed in. Any failure is a no.
 *
 * `orgMayRemoveCurrent` is also true for someone who has moved on: their old institution may still take itself off their
 * current institutions (oxjob #4071), and nothing else.
 */
export function useProfileEditAccess(authorId) {
  const store = useStore();
  const orgMayEdit = ref(false);
  const orgMayRemoveCurrent = ref(false);

  watch(
    () => [authorId.value, store.state.user.id, store.state.user.organizationRole],
    async ([id, userId, role], _old, onCleanup) => {
      orgMayEdit.value = false;
      orgMayRemoveCurrent.value = false;
      if (import.meta.server || !id || !userId || !['owner', 'curator'].includes(role)) return;
      let stale = false;
      onCleanup(() => { stale = true; });
      try {
        const resp = await axios.get(
          `${urlBase.userApi}/authors/${id}/edit-access`, axiosConfig({ userAuth: true }));
        if (stale) return;
        orgMayEdit.value = resp.data?.as === 'organization';
        orgMayRemoveCurrent.value = resp.data?.as !== 'claim' && !!resp.data?.may_remove_current_institution;
      } catch (e) {
        console.warn('edit-access check failed', e?.message);
      }
    },
    { immediate: true }
  );

  return { orgMayEdit, orgMayRemoveCurrent };
}
