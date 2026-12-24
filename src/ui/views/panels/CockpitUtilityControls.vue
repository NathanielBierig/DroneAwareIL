<script setup>
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { t } from '../../../i18n/index.js';
import { vClassToggle } from '../../rail/classToggle.js';
import { useCockpitStore } from '../../stores/cockpit.js';
import { useDisplayStore } from '../../stores/display.js';
import UiButton from '../../kit/UiButton.vue';
import UiIcon from '../../kit/UiIcon.vue';

// The Cockpit's Display launcher and its popover, and the desktop look's
// rail, whose icon stays at the edge as the main page's rails do.
// CockpitDisplayDisclosure presents whether the popover is open and answers
// the controls through the store. The popover's slots are static: the Display
// panel teleports its real controls into them while the Cockpit display
// portal publishes them.
const store = useCockpitStore();
const { displayOpen: open } = storeToRefs(store);
const { cockpitPortal } = storeToRefs(useDisplayStore());
const displayLabel = computed(() =>
  open.value
    ? t('Collapse Cockpit display options')
    : t('Expand Cockpit display options'),
);
</script>

<template>
  <aside id="cockpit-utility-controls" class="cockpit-utility-controls" :aria-label="t('Cockpit display controls')">
    <div class="cockpit-utility-control ui-scroll" v-class-toggle="{ 'is-expanded': open }">
      <div class="cockpit-utility-launcher" data-cockpit-launcher="display">
        <span>{{ t('DISPLAY') }}</span>
        <span class="cockpit-utility-divider" aria-hidden="true"></span>
        <UiButton v-if="open" class="cockpit-utility-collapse" :aria-label="t('Collapse panel')" :title="t('Collapse panel')" @click="store.toggleDisplay({ returnFocus: true })">−</UiButton>
        <UiButton id="cockpit-display-toggle-btn" class="cockpit-utility-glyph" :aria-expanded="String(open)" aria-controls="cockpit-display-panel" :aria-label="displayLabel" :title="displayLabel">{{ open ? '▶' : '◀' }}</UiButton>
      </div>
      <div id="cockpit-display-panel" class="cockpit-utility-popover ui-scroll" v-class-toggle="{ 'uses-shared-display-controls': !!cockpitPortal }" role="group" :aria-label="t('Cockpit display options')" :hidden="!open">
        <div class="cockpit-display-slot" data-cockpit-display-slot="hud"></div>
        <div class="cockpit-display-slot" data-cockpit-display-slot="detection"></div>
        <div class="cockpit-display-slot" data-cockpit-display-slot="parameters"></div>
        <div class="cockpit-display-slot" data-cockpit-display-slot="models3d"></div>
      </div>
    </div>
    <div class="cockpit-utility-rail" :class="{ 'is-open': open }">
      <span class="cockpit-utility-rail__labels" aria-hidden="true">
        <span>{{ t('DISPLAY') }}</span>
      </span>
      <span class="cockpit-utility-rail__icons">
        <UiButton class="cockpit-utility-rail__item" data-cockpit-rail-item="display" :class="{ 'is-on': open }" :aria-expanded="String(open)" aria-controls="cockpit-display-panel" :aria-label="displayLabel" :title="displayLabel" @click="store.toggleDisplay()"><UiIcon name="tune" :size="null" /></UiButton>
      </span>
    </div>
  </aside>
</template>
