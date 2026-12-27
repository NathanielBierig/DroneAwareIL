// Runs before src/main.js (module scripts run in order): gives a bare URL the
// home view, without a reload and without adding a history entry.
import { homeHashFor } from './config/homeView.js';
import { isPhoneWindow } from './config/phone.js';
import { PHONE_MAX_PX } from './regionSidebar/collapse.js';

const next = homeHashFor(window.location.hash, {
  viewportWidth: window.innerWidth,
  phone: isPhoneWindow(window.innerWidth, PHONE_MAX_PX, window),
});
if (next) {
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${window.location.search}${next}`,
  );
}
