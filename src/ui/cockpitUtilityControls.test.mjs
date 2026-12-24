// The Cockpit's Display launcher renders what CockpitDisplayDisclosure
// presents, over happy-dom with the real disclosure bound to it.
import '../testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createApp, nextTick } from 'vue';
import { setLocale } from '../i18n/index.js';
import { applicationI18n } from './i18n.js';
import { CockpitDisplayDisclosure } from './cockpitDisplayDisclosure.js';
import { onKeyDown as cockpitKeyDown } from './cockpitInput.js';
import { syncSignalLayout } from './cockpitLayout.js';
import { useCockpitStore } from './stores/cockpit.js';
import CockpitUtilityControls from './views/panels/CockpitUtilityControls.vue';

function fixture(t) {
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement('div'));
  const outside = document.body.appendChild(document.createElement('button'));
  const pinia = createPinia();
  const app = createApp(CockpitUtilityControls).use(pinia).use(applicationI18n());
  app.mount(host);
  const $ = (id) => document.getElementById(id);
  const calls = [];
  const display = new CockpitDisplayDisclosure({
    root: $('cockpit-utility-controls'),
    toggleButton: $('cockpit-display-toggle-btn'),
    store: useCockpitStore(pinia),
    actions: {
      setPanelCollapsed: (...args) => calls.push(['panel', ...args]),
      setSignalCollapsed: (collapsed) => calls.push(['signal', collapsed]),
      revealStyleParameters: () => calls.push(['reveal']),
      layoutCockpit: () => calls.push(['layout']),
      isCockpitActive: () => true,
      signalUserCollapsed: () => false,
    },
  });
  t.after(() => {
    display.destroy();
    app.unmount();
  });
  return { $, display, calls, outside, pinia };
}

const railItem = () =>
  document.querySelector('[data-cockpit-rail-item="display"]');

test('the popover starts closed', (t) => {
  const { $ } = fixture(t);
  const toggle = $('cockpit-display-toggle-btn');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(toggle.textContent, '◀');
  assert.equal(
    toggle.getAttribute('aria-label'),
    'Expand Cockpit display options',
  );
  assert.equal($('cockpit-display-panel').hidden, true);
  assert.equal(
    toggle
      .closest('.cockpit-utility-control')
      .classList.contains('is-expanded'),
    false,
  );
});

test('opening shows the popover, reveals the parameters and folds Live Signals', async (t) => {
  const { $, display, calls } = fixture(t);
  display.setOpen(true);
  await nextTick();
  assert.equal(display.open, true);
  assert.equal($('cockpit-display-panel').hidden, false);
  assert.equal(
    $('cockpit-display-toggle-btn').getAttribute('aria-expanded'),
    'true',
  );
  assert.deepEqual(calls, [['signal', true], ['reveal'], ['layout']]);
  calls.length = 0;
  display.setOpen(false);
  assert.deepEqual(
    calls,
    [['signal', false], ['layout']],
    'Live Signals come back when the user had not folded them',
  );
});

test('the rail item opens and closes it, and reads as a disclosure', async (t) => {
  const { $, display } = fixture(t);
  railItem().click();
  await nextTick();
  assert.equal($('cockpit-display-panel').hidden, false);
  assert.equal(railItem().getAttribute('aria-expanded'), 'true');
  assert.equal(
    railItem().getAttribute('aria-controls'),
    'cockpit-display-panel',
  );
  railItem().click();
  await nextTick();
  assert.equal(display.open, false);
  assert.equal($('cockpit-display-panel').hidden, true);
});

test('Escape closes it, returns focus to its toggle and leaves Cockpit on', async (t) => {
  const { $, display } = fixture(t);
  display.setOpen(true);
  await nextTick();
  let exits = 0;
  const cockpit = {
    active: true,
    contextCollapsed: true,
    signalUserCollapsed: true,
    exit: () => (exits += 1),
  };
  const onKey = (event) => cockpitKeyDown.call(cockpit, event);
  document.addEventListener('keydown', onKey);
  t.after(() => document.removeEventListener('keydown', onKey));
  $('cockpit-display-toggle-btn').getClientRects = () => [{ width: 1 }];
  $('cockpit-display-panel').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
  assert.equal(display.open, false);
  assert.equal(document.activeElement, $('cockpit-display-toggle-btn'));
  assert.equal(exits, 0);
});

test('Escape inside an expanded nested panel stays with that panel', (t) => {
  const { $, display } = fixture(t);
  display.setOpen(true);
  const nested = document.createElement('div');
  nested.id = 'param-slider-panel';
  const input = nested.appendChild(document.createElement('input'));
  $('cockpit-display-panel').append(nested);
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
  assert.equal(display.open, true);
});

test('an outside press, Live Signals and leaving Cockpit close it', (t) => {
  const { $, display, outside } = fixture(t);
  const press = (target) =>
    target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  display.setOpen(true);
  press($('cockpit-display-panel'));
  assert.equal(display.open, true, 'a press inside keeps it');
  press(outside);
  assert.equal(display.open, false);
  display.setOpen(true);
  window.dispatchEvent(new Event('gev:cockpit-signal-expanded'));
  assert.equal(display.open, false);
  display.setOpen(true);
  window.dispatchEvent(
    new CustomEvent('gev:cockpit-mode-changed', { detail: { active: true } }),
  );
  assert.equal(display.open, true, 'entering Cockpit keeps it');
  window.dispatchEvent(
    new CustomEvent('gev:cockpit-mode-changed', { detail: { active: false } }),
  );
  assert.equal(display.open, false);
});

test('collapsing hands focus to the rail when the toggle is hidden', async (t) => {
  const { $, display } = fixture(t);
  // happy-dom lays nothing out: hide the launcher's toggle as the desktop
  // look does.
  $('cockpit-display-toggle-btn').getClientRects = () => [];
  display.setOpen(true);
  await nextTick();
  document.querySelector('.cockpit-utility-collapse').click();
  await nextTick();
  assert.equal($('cockpit-display-panel').hidden, true);
  assert.equal(document.activeElement, railItem());
});

test('a locale change rewords the launcher', async (t) => {
  const { $ } = fixture(t);
  t.after(() => setLocale('en'));
  const before = $('cockpit-display-toggle-btn').getAttribute('aria-label');
  setLocale('he');
  await nextTick();
  assert.notEqual(
    $('cockpit-display-toggle-btn').getAttribute('aria-label'),
    before,
  );
});

test('a destroyed disclosure answers nothing', (t) => {
  const { display } = fixture(t);
  display.destroy();
  display.setOpen(true);
  assert.equal(display.open, false);
  railItem().click();
  assert.equal(display.open, false);
});

test('the layout pass publishes the strip anchor in CSS lengths', (t) => {
  const { pinia } = fixture(t);
  const signalStream = document.body.appendChild(
    document.createElement('aside'),
  );
  const cockpit = useCockpitStore(pinia);
  syncSignalLayout.call({
    signalStream,
    publishUtilityLayout: (layout) => cockpit.publishUtilityLayout(layout),
  });
  assert.match(cockpit.utilityLayout.top, /^\d+(\.\d+)?px$/);
  assert.match(cockpit.utilityLayout.maxHeight, /^\d+(\.\d+)?px$/);
});
