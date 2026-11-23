// Starts the conditions sidebar on the map page: scopes the briefing styles to
// the sidebar, then runs the briefing page's own form code against its markup.
import briefingCss from '../briefing/briefing.css?raw';
import { scopeBriefingCss } from './scopeCss.js';

const sidebar = document.getElementById('region-sidebar');
if (sidebar) {
  const style = document.createElement('style');
  style.id = 'region-sidebar-styles';
  style.textContent = scopeBriefingCss(briefingCss, '#region-sidebar');
  document.head.appendChild(style);
  // The form code starts itself when #controls exists.
  import('../briefing/page.js');
}
