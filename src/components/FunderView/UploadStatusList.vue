<template>
  <v-card variant="outlined" class="rounded-o bg-white">
    <div class="usl-head">
      <span class="font-weight-bold">Your {{ kind === 'links' ? 'link files' : 'grant data uploads' }}</span>
      <v-spacer />
      <v-btn size="x-small" variant="text" prepend-icon="mdi-refresh" class="text-none" :loading="loading" @click="load">Refresh</v-btn>
    </div>
    <div v-if="!items.length && !loading" class="pa-4 pt-0 text-body-2 text-medium-emphasis">None yet.</div>
    <div v-for="u in items" :key="u.id" class="usl-row">
      <v-chip size="x-small" :color="STATUS[u.status]?.color" variant="tonal" class="usl-chip">{{ STATUS[u.status]?.label || u.status }}</v-chip>
      <div class="flex-grow-1 min-w-0 text-body-2">
        {{ u.filename || 'Upload' }} · {{ u.rows != null ? `${u.rows.toLocaleString()} rows` : '' }}
        <div class="text-caption text-medium-emphasis">
          {{ formatExactDate(u.created) }}<span v-if="u.agreed_by"> · agreed by {{ u.agreed_by }}</span><span v-if="u.loaded_at"> · loaded {{ formatExactDate(u.loaded_at) }}</span>
        </div>
      </div>
    </div>
    <div class="pa-4 pt-2 text-caption text-medium-emphasis">
      Scanned → agreed → loaded (or failed). We delete the raw file once it's loaded, or after 30 days.
    </div>
  </v-card>
</template>

<script setup>
// A funder's uploads and where each one is (GET /funder-uploads?funder=F, oxjob #3033).
import { ref, watch } from 'vue';
import { listFunderUploads } from '@/grantCuration/usersApi';
import { formatExactDate } from '@/composables/useCurationDescriptor';

defineOptions({ name: 'UploadStatusList' });
const props = defineProps({
  funder: { type: String, required: true },
  kind: { type: String, default: 'grants' },
  refresh: { type: Number, default: 0 },
});
const STATUS = {
  scanned: { label: 'Scanned, not submitted', color: undefined },
  agreed: { label: 'Agreed, waiting to load', color: 'primary' },
  loaded: { label: 'Loaded', color: 'success' },
  failed: { label: 'Failed', color: 'error' },
};
const items = ref([]);
const loading = ref(false);
async function load() {
  if (!props.funder) return;
  loading.value = true;
  try {
    items.value = (await listFunderUploads(props.funder)).filter((u) => !u.kind || u.kind === props.kind);
  } catch {
    items.value = [];
  } finally {
    loading.value = false;
  }
}
watch(() => [props.funder, props.refresh], load, { immediate: true });
</script>

<style scoped>
.usl-head { display: flex; align-items: center; padding: 12px 16px 8px; }
.usl-row { display: flex; gap: 10px; align-items: flex-start; padding: 8px 16px; border-top: 1px solid #f0f0f0; }
.usl-chip { flex: none; margin-top: 2px; }
.min-w-0 { min-width: 0; }
</style>
