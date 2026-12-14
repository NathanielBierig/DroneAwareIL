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
import { COLLAPSED_CLASS, startsCollapsed, toggleCollapsed } from './collapse.js';
import { bindPhoneSheet } from './phoneSheet.js';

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
  bindPhoneSheet({ win: window, doc: document, sidebar, toggle });
  const sync = () =>
    toggle?.setAttribute(
      'aria-expanded',
      String(!document.body.classList.contains(COLLAPSED_CLASS)),
    );
  sync();
  toggle?.addEventListener('click', () => {
    toggleCollapsed(document.body);
    sync();
  });
}
import('../ui/gnssNote.js').then((note) => note.setupGnssNote());
