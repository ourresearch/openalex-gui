<template>
  <div class="agree-box">
    <div class="font-weight-bold mb-2">{{ kind === 'links' ? 'Confirm and save' : 'Agree and submit' }}</div>
    <v-checkbox v-model="confidential" hide-details density="compact" class="agree-check">
      <template #label>
        <span class="text-body-2">
          This file contains no confidential or personal data beyond investigator names and affiliations.
        </span>
      </template>
    </v-checkbox>
    <v-checkbox v-model="cc0" hide-details density="compact" class="agree-check">
      <template #label>
        <span class="text-body-2">
          I understand that everything we submit will be public under
          <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener" @click.stop>CC0</a>,
          on openalex.org and in the OpenAlex API and snapshot.
        </span>
      </template>
    </v-checkbox>
    <v-text-field v-model="name" label="Your full name" variant="outlined" density="compact" hide-details class="mt-3 agree-name" />
    <div class="text-caption text-medium-emphasis mt-1">We record your name, the time and the file's fingerprint with the {{ kind === 'links' ? 'file' : 'upload' }}.</div>
    <v-btn class="mt-3" variant="flat" color="primary" :disabled="!ready" :loading="loading"
           @click="$emit('agree', { confidentiality: true, cc0: true, name: name.trim() })">
      {{ kind === 'links' ? 'Save these links' : 'Submit grant data' }}
    </v-btn>
  </div>
</template>

<script setup>
// The agreement before a funder's file is used (oxjob #3033, CONTRACT.md §4): two required ticks and a typed name,
// sent as POST /funder-uploads/<id>/agree {confidentiality, cc0, name}.
import { ref, computed } from 'vue';

defineOptions({ name: 'AgreeBox' });
defineProps({
  kind: { type: String, default: 'grants' },
  loading: { type: Boolean, default: false },
});
defineEmits(['agree']);
const confidential = ref(false);
const cc0 = ref(false);
const name = ref('');
const ready = computed(() => confidential.value && cc0.value && name.value.trim().length >= 3);
</script>

<style scoped>
.agree-box { background: #f7f7f5; border-radius: 8px; padding: 14px 16px; }
.agree-check :deep(.v-label) { opacity: 1; }
.agree-name { max-width: 360px; }
</style>
