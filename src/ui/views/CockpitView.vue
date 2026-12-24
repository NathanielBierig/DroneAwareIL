<script setup>
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { t } from '../../i18n/index.js';
import {
  createInstrumentState,
  createRouteState,
  createVisionState,
} from '../cockpitInstrumentState.js';
import { vClassToggle } from '../rail/classToggle.js';
import { useCockpitStore } from '../stores/cockpit.js';
import { useGlobeActionsStore } from '../stores/globeActions.js';
import CockpitBriefing from './panels/CockpitBriefing.vue';
import CockpitProgress from './panels/CockpitProgress.vue';
import CockpitRollingValue from './panels/CockpitRollingValue.vue';
import CockpitUtilityControls from './panels/CockpitUtilityControls.vue';
import UiButton from '../kit/UiButton.vue';
import UiIcon from '../kit/UiIcon.vue';

// The Cockpit HUD. The Cockpit controller presents the instruments, the
// destination arrow and the vision selector on every HUD update; until it
// does, they show the state they start in. The controller also publishes
// which surfaces are shown and the utility strip's measured layout; the
// layout pass stays with it, and the controls keep its listeners.
const {
  presence,
  instruments,
  route,
  vision,
  utilityLayout,
} = storeToRefs(useCockpitStore());
const active = computed(() => Boolean(presence.value?.active));
// An application provider's subject (src/cockpitSubjectProviders.js): a
// window view whose readouts, labels and texts the provider words.
const generic = computed(() => presence.value?.subjectGeneric === true);
const labels = computed(() => presence.value?.subjectLabels ?? null);
const subject = computed(() =>
  generic.value ? presence.value.subjectKind : 'aircraft',
);
const hudLabel = computed(() =>
  generic.value ? labels.value?.view : t('Aircraft cockpit view'),
);
const exitLabel = computed(() =>
  generic.value ? labels.value?.exit : t('Exit cockpit view'),
);
const exitText = computed(() =>
  generic.value ? labels.value?.exitText : t('EXIT COCKPIT'),
);
// Look-around: only a provider's view that has it.
const looks = computed(
  () => generic.value && Boolean(presence.value?.subjectLook),
);
const aheadLabel = computed(() => presence.value?.subjectLook?.aheadLabel);
const veilStyle = computed(() => ({
  opacity: String(hud.value.veil?.level ?? 0),
}));
const globe = useGlobeActionsStore();
const { resetBusy } = storeToRefs(globe);
const initialInstruments = createInstrumentState();
const initialRoute = createRouteState();
const initialVision = createVisionState();
const hud = computed(() => instruments.value ?? initialInstruments);
const direction = computed(() => (route.value ?? initialRoute).direction);
// Where a provider's view is turned; an aircraft's always rests.
const look = computed(() => hud.value.look ?? initialInstruments.look);
const v = computed(() => vision.value ?? initialVision);
const visionLabel = computed(() =>
  t('Current cockpit vision style: {style}. Activate for next style.', {
    style: v.value.name,
  }),
);
const visionTitle = computed(() =>
  t('Current style: {style} — click for next', { style: v.value.name }),
);
// The utility strip's measured anchor and height limits; a null value leaves
// the stylesheet's fallback.
const utilityStyle = computed(() => ({
  '--cockpit-utility-top': utilityLayout.value?.top ?? null,
  '--cockpit-utility-max-height': utilityLayout.value?.maxHeight ?? null,
  '--cockpit-utility-expanded-max-height':
    utilityLayout.value?.expandedMaxHeight ?? null,
}));
const tickStyle = (tick) =>
  tick.slot === null
    ? undefined
    : { '--slot': tick.slot, '--depth': tick.depth, '--curve': tick.curve };
</script>

<template>
  <!-- Aircraft first-person view, or an application's own subject. It can be entered from the visible view switcher. -->
  <section id="cockpit-hud" :aria-label="hudLabel" :hidden="!active" :data-subject="subject" :data-generic="generic ? '' : undefined" :data-progress="generic && hud.progress ? '' : undefined" :style="utilityStyle" v-class-toggle="{ 'signals-active': active }" :data-layer="hud.layer ?? undefined">
    <!-- A provider's view may darken the picture (a veil), the HUD above it. -->
    <div v-if="generic && hud.veil" class="cockpit-veil" :class="{ streaks: hud.veil.streaks }" :style="veilStyle" aria-hidden="true"></div>
    <div class="cockpit-visor-shell" aria-hidden="true">
      <div v-if="!generic" class="cockpit-roll-arc">
        <span style="--slot:-3;--depth:3">−30</span>
        <span style="--slot:-2;--depth:2">−20</span>
        <span style="--slot:-1;--depth:1">−10</span>
        <span class="active" style="--slot:0;--depth:0">0</span>
        <span style="--slot:1;--depth:1">+10</span>
        <span style="--slot:2;--depth:2">+20</span>
        <span style="--slot:3;--depth:3">+30</span>
      </div>
      <div v-if="!generic" class="cockpit-pitch-rail cockpit-pitch-rail-left">
        <span>+20</span><span>+10</span><span class="active">00</span><span>−10</span><span>−20</span>
      </div>
      <div v-if="!generic" class="cockpit-pitch-rail cockpit-pitch-rail-right">
        <span>+20</span><span>+10</span><span class="active">00</span><span>−10</span><span>−20</span>
      </div>
      <div class="cockpit-horizon-guide">
        <span></span><small>{{ t('LEVEL') }}</small><span></span>
      </div>
      <div id="cockpit-route-direction" class="cockpit-route-direction" :hidden="!direction.visible" :aria-label="t('Estimated destination direction')" :style="direction.angle === null ? undefined : { '--route-angle': direction.angle }">
        <svg class="cockpit-route-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M12 2 4.58 19.93c-.34.83.51 1.63 1.31 1.27L12 18.47l6.11 2.73c.8.36 1.65-.44 1.31-1.27L12 2Z" />
        </svg>
        <small id="cockpit-route-direction-label">{{ direction.label }}</small>
      </div>
      <div v-if="!generic" class="cockpit-visor-status cockpit-visor-status-left">{{ t('OPTICAL PLANE · 01') }}</div>
      <div v-if="!generic" class="cockpit-visor-status cockpit-visor-status-right">{{ t('VISOR LOCK · ACTIVE') }}</div>
    </div>
    <div v-if="!generic" id="cockpit-speed-rim" class="cockpit-altitude-rim cockpit-speed-rim" v-class-toggle="{ unavailable: hud.speedRim.unavailable }">
      <span class="cockpit-altitude-rim-label">{{ t('GROUND SPEED · KTS') }}</span>
      <div class="cockpit-altitude-rim-rail"></div>
      <div class="cockpit-altitude-rim-scale">
        <span v-for="(tick, index) in hud.speedRim.ticks" :key="index" data-speed-rim-tick :hidden="tick.hidden" :class="{ major: tick.major }" :style="tickStyle(tick)"><b>{{ tick.label }}</b><i></i></span>
      </div>
      <div class="cockpit-altitude-rim-pointer">
        <UiIcon name="arrow_right" :size="null" />
        <strong id="cockpit-speed-rim-value">{{ hud.speedRim.value }}</strong>
      </div>
    </div>
    <div v-if="!generic" id="cockpit-altitude-rim" class="cockpit-altitude-rim" v-class-toggle="{ unavailable: hud.altitudeRim.unavailable }">
      <span class="cockpit-altitude-rim-label">{{ t('ALTITUDE · FT') }}</span>
      <div class="cockpit-altitude-rim-rail"></div>
      <div class="cockpit-altitude-rim-scale">
        <span v-for="(tick, index) in hud.altitudeRim.ticks" :key="index" data-altitude-rim-tick :hidden="tick.hidden" :class="{ major: tick.major }" :style="tickStyle(tick)"><b>{{ tick.label }}</b><i></i></span>
      </div>
      <div class="cockpit-altitude-rim-pointer">
        <strong id="cockpit-altitude-rim-value">{{ hud.altitudeRim.value }}</strong>
        <UiIcon name="arrow_left" :size="null" />
      </div>
    </div>
    <div class="cockpit-topline">
      <div>
        <span class="cockpit-kicker">{{ generic ? hud.kicker : t('FIRST PERSON') }}</span>
        <strong id="cockpit-callsign">{{ hud.callsign }}</strong>
        <span id="cockpit-aircraft-meta" v-class-toggle="{ emergency: hud.meta.emergency }" class="cockpit-aircraft-meta" :data-tone="generic ? hud.meta.tone : undefined">{{ hud.meta.text }}</span>
      </div>
      <div class="cockpit-vision-controls" role="group" :aria-label="t('Cockpit vision style')">
        <UiButton id="cockpit-vision-previous" class="cockpit-vision-nav" :aria-label="t('Previous cockpit vision style')" :title="t('Previous vision style')">
          <UiIcon name="chevron_left" :size="null" />
          <small>{{ t('PREV') }}</small>
        </UiButton>
        <UiButton id="cockpit-vision-current" class="cockpit-vision-current" :data-cockpit-vision="v.mode" :aria-label="visionLabel" :title="visionTitle">
          <small>{{ t('CURRENT') }}</small>
          <strong id="cockpit-vision-current-label" aria-live="polite">{{ v.label }}</strong>
        </UiButton>
        <UiButton id="cockpit-vision-next" class="cockpit-vision-nav" :aria-label="t('Next cockpit vision style')" :title="t('Next vision style')">
          <small>{{ t('NEXT') }}</small>
          <UiIcon name="chevron_right" :size="null" />
        </UiButton>
      </div>
    </div>
    <UiIcon v-if="!generic" name="my_location" class="cockpit-reticle" :size="null" />
    <!-- A provider's banner: a status that names where the subject is. -->
    <div v-if="generic && hud.banner" class="cockpit-banner" role="status" :data-tone="hud.banner.tone">
      <strong>{{ hud.banner.title }}</strong>
      <small v-if="hud.banner.detail">{{ hud.banner.detail }}</small>
    </div>
    <!-- A view turned off its rest says where it looks and offers the way back. -->
    <div v-if="looks" class="cockpit-look" :hidden="!look.offset">
      <span id="cockpit-look-readout" class="cockpit-look-readout" aria-live="polite">{{ look.readout }}</span>
      <UiButton id="cockpit-look-ahead" class="cockpit-look-ahead" :aria-label="aheadLabel" :title="t('Look ahead (Home or 0)')" aria-keyshortcuts="Home 0">
        <span>{{ t('LOOK AHEAD') }}</span>
      </UiButton>
    </div>
    <div class="cockpit-compass" :aria-label="generic ? hudLabel : t('Current aircraft heading')">
      <div class="cockpit-instrument-row">
        <!-- A provider's HUD view without a speed has no speed readout. -->
        <div v-if="!generic || hud.speed" class="cockpit-readout cockpit-speed">
          <span v-if="!generic" class="cockpit-readout-label">{{ t('GROUND SPEED') }}</span>
          <span v-else-if="hud.speedTag" class="cockpit-readout-label cockpit-speed-tag" :data-tone="hud.speedTone">{{ hud.speedTag }}</span>
          <CockpitRollingValue id="cockpit-speed-value" tag="strong" :reading="hud.speed" placeholder="---" />
          <span class="cockpit-readout-unit">{{ generic ? hud.speedUnit : t('KTS') }}</span>
        </div>
        <div class="cockpit-heading-value"><CockpitRollingValue id="cockpit-heading-value" :reading="hud.heading" placeholder="---" :circular-range="360" /><small>°</small></div>
        <div v-if="!generic" class="cockpit-readout cockpit-altitude">
          <span class="cockpit-readout-label">{{ t('ALTITUDE') }}</span>
          <CockpitRollingValue id="cockpit-altitude-value" tag="strong" :reading="hud.altitude" placeholder="-----" />
          <span class="cockpit-readout-unit">{{ t('FT') }}</span>
        </div>
      </div>
      <UiIcon name="arrow_drop_down" class="cockpit-heading-caret" :size="null" />
      <div class="cockpit-compass-tape" id="cockpit-compass-tape" aria-hidden="true"><span v-for="division in hud.compass" :key="division.heading ?? division.slot" :class="(division.active ?? division.slot === 0) ? 'active' : ''" :style="{ '--slot': division.slot, '--depth': Math.abs(division.slot) }">{{ division.label }}</span></div>
    </div>
    <div class="cockpit-position-readout">
      <span id="cockpit-clock">{{ hud.clock }}</span>
      <span id="cockpit-position">{{ hud.position }}</span>
    </div>
    <!-- A provider's board: its readout cards, then the sources of what they show. -->
    <div v-if="generic && (hud.readouts.length || hud.sources.length)" class="cockpit-board">
      <div v-for="row in hud.readouts" :key="row.id" class="cockpit-board-card" :data-readout="row.id" :data-tone="row.tone">
        <small v-if="row.label">{{ row.label }}</small>
        <strong v-if="row.value">{{ row.value }}</strong>
        <span v-if="row.detail">{{ row.detail }}</span>
      </div>
      <dl v-if="hud.sources.length" class="cockpit-sources">
        <div v-for="row in hud.sources" :key="row.id" :data-source="row.id" :data-tone="row.tone">
          <dt v-if="row.label">{{ row.label }}</dt>
          <dd>{{ row.text }}</dd>
        </div>
      </dl>
    </div>
    <CockpitProgress v-if="generic && hud.progress" :progress="hud.progress" />
    <CockpitBriefing />
    <CockpitUtilityControls />
    <div class="cockpit-help"><bdi>{{ t('ESC EXIT') }}</bdi><template v-if="looks"> <span>·</span> <bdi>{{ t('ARROWS LOOK') }}</bdi> <span>·</span> <bdi>{{ t('HOME RESET') }}</bdi></template></div>
  </section>

  <nav id="view-switcher" :aria-label="t('View switcher')">
    <UiButton id="cockpit-reset-globe" :aria-label="resetBusy ? t('Resetting cockpit to full globe view') : t('Reset cockpit to full globe view')" :title="t('Exit cockpit and return to full globe view')" :hidden="!active" @click="globe.act('reset')">
      <UiIcon name="public" :size="null" />
      <span>{{ t('RESET') }}</span>
    </UiButton>
    <UiButton id="map-view-switch" :aria-label="exitLabel" aria-keyshortcuts="Escape" :title="exitLabel" :hidden="!active">
      <UiIcon name="close_fullscreen" :size="null" />
      <span>{{ exitText }}</span>
    </UiButton>
  </nav>
</template>
