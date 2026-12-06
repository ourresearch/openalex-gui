<template>
  <div class="check-rules text-body-2">
    <div class="font-weight-medium mb-1">It goes public when any one of these is true:</div>
    <ul>
      <li>the number fits {{ funderName || 'the funder' }}'s grant-number format;</li>
      <li>the number appears in the funding information or acknowledgements of one of your works;</li>
      <li>{{ funderName || 'the funder' }} or OpenAlex staff confirm it.</li>
    </ul>
    <div class="text-caption text-medium-emphasis mt-1">Until then only you, the funder and OpenAlex staff see it.</div>
  </div>
</template>

<script setup>
// The three checks that make a researcher-added grant public (Kyle, 6 Dec 2026; oxjob #3033).
defineOptions({ name: 'CheckRules' });
defineProps({ funderName: { type: String, default: '' } });
</script>

<style scoped>
.check-rules { background: #f7f7f5; border-radius: 6px; padding: 10px 12px; }
.check-rules ul { margin: 0 0 0 18px; padding: 0; }
</style>
