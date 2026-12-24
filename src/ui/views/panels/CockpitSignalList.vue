<script setup>
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { useCockpitStore } from '../../stores/cockpit.js';

// The Cockpit's live signal rows. The Cockpit controller presents them;
// until it does, the list is empty. The template is one line: templates keep
// whitespace.
const { signals } = storeToRefs(useCockpitStore());
const rows = computed(() => signals.value ?? []);
</script>

<template>
  <ol id="cockpit-signal-list" class="cockpit-signal-list" aria-live="polite"><li v-for="row in rows" :key="row.key" :class="row.className" :data-signal-key="row.key"><time>{{ row.time }}</time><div><strong>{{ row.title }}</strong><span>{{ row.detail }}</span></div></li></ol>
</template>
