// Which funder record a funder-portal page is about (oxjob #3033). A curator works on their organization's funder ids
// (users-api organizations.funder_ids); an org linked to several records picks one with ?funder=F…. Staff may open
// any funder with ?funder=F….
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api';
import { shortFunderId, fullId } from '@/grantCuration/ids';

export function useFunderContext() {
  const store = useStore();
  const route = useRoute();
  const router = useRouter();
  const isStaff = computed(() => !!store.getters['user/hasSiteWideAccess']);
  const orgFunderIds = computed(() => (store.getters['user/organizationFunderIds'] || []).map(shortFunderId).filter(Boolean));
  const requested = computed(() => shortFunderId(route.query.funder));
  const funderIds = computed(() => {
    const ids = [...orgFunderIds.value];
    if (requested.value && isStaff.value && !ids.includes(requested.value)) ids.unshift(requested.value);
    return ids;
  });
  const funderId = computed(() => (requested.value && funderIds.value.includes(requested.value) ? requested.value : funderIds.value[0] || ''));
  const funderFull = computed(() => fullId(funderId.value));
  // The org's own record: its curators may edit its policy (organizations.funder_policy).
  const isOwnFunder = computed(() => orgFunderIds.value.includes(funderId.value));
  const orgId = computed(() => store.state.user.organizationId);

  const funder = ref(null);
  const funders = ref([]); // records for the picker
  const loading = ref(false);

  async function load() {
    if (!funderIds.value.length) { funder.value = null; return; }
    loading.value = true;
    try {
      const resp = await api.get('funders', { filter: `openalex:${funderIds.value.join('|')}`, 'per-page': 50 });
      funders.value = resp?.results || [];
      funder.value = funders.value.find((f) => shortFunderId(f.id) === funderId.value) || null;
    } catch (e) {
      console.warn('funder portal: funder load failed', e);
    } finally {
      loading.value = false;
    }
  }
  watch(funderIds, load, { immediate: true });
  watch(funderId, () => { funder.value = funders.value.find((f) => shortFunderId(f.id) === funderId.value) || funder.value; });

  function setFunder(id) {
    router.replace({ query: { ...route.query, funder: shortFunderId(id) } });
  }

  return { funderIds, funderId, funderFull, funder, funders, loading, setFunder, isStaff, isOwnFunder, orgId, reload: load };
}
