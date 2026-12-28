// Starts the conditions sidebar on the map page: scopes the briefing styles to
// the sidebar, then runs the briefing page's own form code against its markup.
import briefingCss from '../briefing/briefing.css?raw';
import {
  BRIEF_AT_EVENT,
  applyBriefAt,
  hideHintOnFirstClick,
  scrollResultAfterMapClick,
} from './briefAt.js';
import { bindPlaceSearch } from './placeSearch.js';
import { scopeBriefingCss } from './scopeCss.js';
import {
  COLLAPSED_CLASS,
  startsCollapsed,
  toggleCollapsed,
} from './collapse.js';
import { bindPhoneSheet } from './phoneSheet.js';
import { trackHomeEdge } from '../ui/homeEdge.js';
import { bindPanelResize } from '../ui/panelResize.js';
import { PANEL_CHANGE_EVENT } from '../app/panelScale.js';

const sidebar = document.getElementById('region-sidebar');
if (sidebar) {
  const style = document.createElement('style');
  style.id = 'region-sidebar-styles';
  style.textContent = scopeBriefingCss(briefingCss, '#region-sidebar');
  document.head.appendChild(style);
  // The form code starts itself when #controls exists.
  import('../briefing/page.js');
  scrollResultAfterMapClick(window, () => document.getElementById('result'));
  const searchInput = document.getElementById('place-search');
  if (searchInput)
    bindPlaceSearch({
      win: window,
      doc: document,
      input: searchInput,
      list: document.getElementById('place-search-list'),
      note: document.getElementById('place-search-note'),
    });
  hideHintOnFirstClick(
    window,
    document.getElementById('click-hint'),
    document.getElementById('click-hint-close'),
  );
  // A click on the map opens the sidebar if it is tucked away, and briefs
  // that spot.
  window.addEventListener(BRIEF_AT_EVENT, (event) => {
    document.body.classList.remove(COLLAPSED_CLASS);
    document
      .getElementById('region-sidebar-toggle')
      ?.setAttribute('aria-expanded', 'true');
    applyBriefAt(
      {
        place: document.getElementById('place'),
        lat: document.getElementById('lat'),
        lon: document.getElementById('lon'),
        form: document.getElementById('controls'),
      },
      event.detail,
    );
  });
  // The collapse button. A phone starts with the sidebar down: a bottom sheet
  // showing only the slim verdict bar (phoneSheet.js owns its gestures, and
  // the button becomes its grab bar).
  const toggle = document.getElementById('region-sidebar-toggle');
  if (startsCollapsed(window.innerWidth))
    document.body.classList.add(COLLAPSED_CLASS);
  trackHomeEdge(window, document);
  bindPhoneSheet({ win: window, doc: document, sidebar, toggle });
  const sync = () =>
    toggle?.setAttribute(
      'aria-expanded',
      String(!document.body.classList.contains(COLLAPSED_CLASS)),
    );
  sync();
  const toggleSidebar = () => {
    toggleCollapsed(document.body);
    sync();
  };
  toggle?.addEventListener('click', toggleSidebar);
  bindDesktopPanels(toggleSidebar);
}

/**
 * Issue 53: drag handles on the inner edges of the two desktop panels, and a
 * hide/show tab for the data layers panel. Widths are never stored.
 */
function bindDesktopPanels(toggleSidebar) {
  const body = document.body;
  // Tell the map a panel is about to change width (src/app/panelScale.js).
  const announce = () => window.dispatchEvent(new Event(PANEL_CHANGE_EVENT));
  // The sidebar opens and closes by a class on <body> (its button, a map
  // click, the phone sheet): watch the class, not each caller.
  let sidebarCollapsed = body.classList.contains(COLLAPSED_CLASS);
  new MutationObserver(() => {
    const now = body.classList.contains(COLLAPSED_CLASS);
    if (now !== sidebarCollapsed) announce();
    sidebarCollapsed = now;
  }).observe(body, { attributes: true, attributeFilter: ['class'] });
  const px = (name) =>
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(name),
    ) || 0;
  const dataPanel = () => document.getElementById('data-panel');
  const dockOpen = () => {
    const panel = dataPanel();
    return Boolean(
      panel?.classList.contains('active') &&
      !panel.classList.contains('collapsed'),
    );
  };
  const strip = () => px('--side-dock-strip') || 48;
  const sidebarWidth = () =>
    body.classList.contains(COLLAPSED_CLASS)
      ? px('--region-sidebar-strip')
      : document.getElementById('region-sidebar')?.getBoundingClientRect()
          .width || 0;
  const dockWidth = () =>
    document.getElementById('left-panel-stack')?.getBoundingClientRect()
      .width || px('--side-dock-width');

  // The data layers panel opens and closes through its own controls, so the
  // panel code and the address (ui=d.c.*) stay in step.
  const dockToggle = document.getElementById('side-dock-toggle');
  const toggleDock = () => {
    const panel = dataPanel();
    if (!panel) return;
    const collapseButton = panel.querySelector(
      '.panel-collapse-btn[data-collapse-target="data-panel"]',
    );
    if (panel.classList.contains('active') && collapseButton)
      collapseButton.click();
    else document.querySelector('[data-rail-item="data-panel"]')?.click();
  };
  dockToggle?.addEventListener('click', toggleDock);
  let dockWasOpen = null;
  const syncDock = () => {
    const open = dockOpen();
    if (dockWasOpen !== null && open !== dockWasOpen) announce();
    dockWasOpen = open;
    dockToggle?.setAttribute('aria-expanded', String(open));
  };
  // The panel is built after this script runs: wait for it, then follow it.
  const follow = () => {
    const panel = dataPanel();
    if (!panel) return false;
    new MutationObserver(syncDock).observe(panel, {
      attributes: true,
      attributeFilter: ['class'],
    });
    syncDock();
    return true;
  };
  if (!follow()) {
    const watch = new MutationObserver(() => {
      if (follow()) watch.disconnect();
    });
    watch.observe(body, { childList: true, subtree: true });
  }

  const leftHandle = document.getElementById('side-dock-resize');
  if (leftHandle)
    bindPanelResize({
      win: window,
      doc: document,
      handle: leftHandle,
      side: 'left',
      currentWidth: dockWidth,
      reserved: () => strip() + sidebarWidth(),
      strip,
      toggle: toggleDock,
      onChange: announce,
    });
  const rightHandle = document.getElementById('region-sidebar-resize');
  if (rightHandle)
    bindPanelResize({
      win: window,
      doc: document,
      handle: rightHandle,
      side: 'right',
      currentWidth: sidebarWidth,
      reserved: () => strip() + (dockOpen() ? dockWidth() : 0),
      toggle: toggleSidebar,
      onChange: announce,
    });
}
import('../ui/gnssNote.js').then((note) => note.setupGnssNote());
