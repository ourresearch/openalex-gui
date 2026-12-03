<template>
  <div>
    <h1 class="text-h5 font-weight-bold mb-2">Grant reporting</h1>
    <p class="text-body-2 text-grey-darken-1 mb-6">
      Check what your grants produced. We've linked the outputs we could find; remove anything that's wrong and add
      what's missing. Changes are applied in 1-2 days, and your funders see them in OpenAlex.
    </p>
    <p v-if="authorId" class="text-body-2 mb-6 mt-n3">
      <router-link to="/settings/grants/funders">Check the funders on your works</router-link>, including funding with no grant number.
    </p>

    <v-card v-if="!authorId" variant="outlined" class="rounded-o pa-5">
      <div class="font-weight-bold mb-1">Claim your author profile first</div>
      <div class="text-body-2 text-medium-emphasis mb-3">
        Grant reporting works from your OpenAlex author profile: it lists the grants that name you as an investigator.
      </div>
      <v-btn variant="flat" color="primary" to="/settings/profile">Go to your profile settings</v-btn>
    </v-card>

    <div v-else-if="loading" class="pa-6 text-center">
      <v-progress-circular indeterminate size="24" width="2" color="grey" />
    </div>

    <v-card v-else-if="!grants.length" variant="outlined" class="rounded-o pa-5">
      <div class="font-weight-bold mb-1">No grants yet</div>
      <div class="text-body-2 text-medium-emphasis">
        We haven't found a grant that names you as an investigator. Funders publish their grant lists to OpenAlex;
        if yours doesn't, ask them to.
      </div>
    </v-card>

    <template v-else>
      <v-card
        v-for="g in grants"
        :key="g.id"
        variant="outlined"
        class="rounded-o pa-4 mb-3 grant-card"
        :to="`/settings/grants/${shortAwardId(g.id)}`"
      >
        <div class="text-caption text-medium-emphasis">
          {{ g.funder?.display_name }}<span v-if="g.funder_scheme"> · {{ g.funder_scheme }}</span>
        </div>
        <div class="text-subtitle-1 font-weight-bold grant-title">{{ g.display_name || g.funder_award_id }}</div>
        <div class="text-body-2 text-medium-emphasis">
          {{ g.funder_award_id }}<span v-if="grantDates(g)"> · {{ grantDates(g) }}</span><span v-if="grantAmount(g)"> · {{ grantAmount(g) }}</span>
        </div>
        <div class="mt-3">
          <v-chip size="small" variant="outlined" :color="g.funded_outputs_count ? 'success' : 'warning'">
            {{ g.funded_outputs_count || 0 }} {{ g.funded_outputs_count === 1 ? 'output' : 'outputs' }} linked
          </v-chip>
        </div>
      </v-card>
      <div v-if="count > grants.length" class="text-body-2 text-medium-emphasis mt-2">
        Showing the {{ grants.length }} most recent of {{ count }} grants.
      </div>
    </template>
  </div>
</template>

<script setup>
// Grant reporting, step 1 (oxjob #2653): the signed-in researcher's grants, from the awards that name their claimed
// author profile as an investigator (#1847).
import { ref, computed, watch, onMounted } from 'vue';
import { useStore } from 'vuex';
import { useHead } from '@unhead/vue';
import { api } from '@/api';
import { shortAwardId, grantDates, grantAmount } from '@/views/Settings/grantFormat';

defineOptions({ name: 'SettingsGrants' });
useHead({ title: 'Grant reporting' });

const store = useStore();
const authorId = computed(() => store.getters['user/userAuthorId']);
const grants = ref([]);
const count = ref(0);
const loading = ref(true);

async function load() {
  if (!authorId.value) { loading.value = false; return; }
  loading.value = true;
  try {
    const short = String(authorId.value).match(/A\d+/i)?.[0];
    const url = api.makeUrl('awards', {
      filter: `investigators.author.id:${short}`,
      sort: 'start_year:desc',
      'per-page': 50,
      select: 'id,display_name,funder,funder_award_id,funder_scheme,start_date,end_date,start_year,end_year,amount,currency,funded_outputs_count',
    });
    const resp = await api.getResultsList(url);
    grants.value = resp?.results || [];
    count.value = resp?.meta?.count || 0;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch(authorId, load);
</script>

<style scoped>
.grant-card { background: #fff; }
.grant-title { line-height: 1.35; margin: 2px 0 4px; }
</style>
