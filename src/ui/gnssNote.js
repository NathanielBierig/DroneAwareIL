/**
 * @module ui/gnssNote
 * @description One line on the map for a quiet or spotty live day, so the GNSS
 * layer is visible when few or no hexes are violet. The layer reports
 * `gnss:live-summary` events; a busy day, a replay or no data shows nothing
 * (docs/superpowers/specs/2026-12-14-gnss-three-days-design.md).
 */
import { onLocaleChange, t, tn } from '../i18n/index.js';

/**
 * @param {{observed: number, recent: number, hours: number}|null} summary
 * @returns {string} Empty when there is nothing to say.
 */
export function gnssNoteText(summary) {
  if (!summary || !summary.observed || summary.recent > 2) return '';
  if (!summary.recent)
    return t(
      'No interference indicators seen in the last {hours} h. Not a clearance.',
      {
        hours: summary.hours,
      },
    );
  return tn(
    summary.recent,
    '{count} area with interference indicators in the last {hours} h',
    '{count} areas with interference indicators in the last {hours} h',
    { hours: summary.hours },
  );
}

/** Keep `#gnss-note` in step with the layer. */
export function setupGnssNote(doc = globalThis.document) {
  const element = doc?.getElementById('gnss-note');
  if (!element) return;
  let last = null;
  const show = () => {
    const text = gnssNoteText(last);
    element.textContent = text;
    element.hidden = !text;
  };
  globalThis.addEventListener('gnss:live-summary', (event) => {
    last = event.detail;
    show();
  });
  onLocaleChange(show);
}
