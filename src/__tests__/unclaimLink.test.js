import { describe, it, expect, vi } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';

const route = vi.hoisted(() => ({ query: {} }));
vi.mock('vue-router', () => ({ useRoute: () => route }));

import { createStore } from 'vuex';
import AuthorProfileSection from '@/components/AuthorProfile/AuthorProfileSection.vue';
import { copy } from '@/components/Entity/claimCopy.js';

// The email about a profile we claimed for a new account links to /settings/profile?unclaim=1 (oxjob #4380).
async function page(query, authorId) {
  route.query = query;
  const store = createStore({ modules: { user: { namespaced: true, state: { claim: null }, getters: {
    userAuthorId: () => authorId, authorClaim: () => null, claim: () => null, userId: () => 'u1' } } } });
  const app = createSSRApp({ render: () => h(AuthorProfileSection) });
  app.use(store);
  const stub = { inheritAttrs: false, setup: (_, { slots }) => () => h('div', slots.default?.()) };
  for (const name of ['v-chip', 'v-menu', 'v-btn', 'v-icon', 'v-list', 'v-list-item', 'v-list-item-title', 'v-card',
    'v-card-title', 'v-card-text', 'v-card-actions', 'v-spacer', 'router-link']) app.component(name, stub);
  app.component('v-dialog', { props: ['modelValue'], setup: (p, { slots }) => () => (p.modelValue ? h('dialog', slots.default()) : null) });
  return renderToString(app);
}

describe('/settings/profile?unclaim=1', () => {
  it('asks whether to unclaim, once a profile is claimed', async () => {
    const asks = '<dialog';
    expect(await page({ unclaim: '1' }, 'https://openalex.org/A1')).toContain(asks);
    expect(await page({ unclaim: '1' }, 'https://openalex.org/A1')).toContain(copy.profileSettings.unclaimConfirm);
    expect(await page({}, 'https://openalex.org/A1')).not.toContain(asks);
    expect(await page({ unclaim: '1' }, null)).not.toContain(asks);
  });
});
