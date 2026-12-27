import { inRegion } from '../config/region.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from '../regionSidebar/briefAt.js';
import { msg } from '../i18n/index.js';

export const LINK_VIEW_FAILED = msg(
  "The spot or day in this link can't be used. Showing the live map.",
);

const GNSS_ID = 'gnss-integrity';

/**
 * The spot last asked about (map click, place search or the Brief button),
 * kept in memory only, for the Share button. A spot outside the region gets no
 * briefing, so it does not replace the last one.
 */
export function rememberSpot(win) {
  let spot = null;
  const remember = ({ detail } = {}) => {
    if (inRegion(detail?.lat, detail?.lon))
      spot = { lat: detail.lat, lon: detail.lon };
  };
  win?.addEventListener(BRIEF_AT_EVENT, remember);
  win?.addEventListener(GO_TO_EVENT, remember);
  return {
    get: () => spot,
    stop() {
      win?.removeEventListener(BRIEF_AT_EVENT, remember);
      win?.removeEventListener(GO_TO_EVENT, remember);
    },
  };
}

/** The GNSS layer, which owns replay, or null before the layers exist. */
export const replayLayerOf = (dataManager) =>
  dataManager?.layers?.get(GNSS_ID)?.module ?? null;

/**
 * Show what a link asked for: the recorded day first, then the spot. A day that
 * cannot be shown drops the spot too, so the person gets the plain live map and
 * is told. Whatever they already chose themselves wins.
 *
 * @returns {Promise<boolean>} false when the link's spot or day was not usable.
 */
export async function restoreLinkView({
  linkView,
  dataManager,
  win,
  spots,
  isCurrent = () => true,
}) {
  if (!linkView) return true;
  if (linkView.bad) return false;
  const { spot, replay } = linkView;
  if (replay) {
    const layer = replayLayerOf(dataManager);
    if (!layer) return false;
    if (layer.getReplayState()) return true;
    if (!dataManager.isEffectivelyEnabled(GNSS_ID))
      await dataManager.toggle(GNSS_ID, { origin: 'programmatic' });
    if (!isCurrent()) return true;
    if (!(await layer.setReplay(replay))) return !isCurrent();
  }
  if (spot && isCurrent() && !spots?.get()) {
    // keepView: the link's own camera stays; only the reticle and card move.
    // fromLink: nobody tapped, so the first-visit card is not marked as read.
    const detail = { ...spot, keepView: true, fromLink: true };
    win.dispatchEvent(new CustomEvent(GO_TO_EVENT, { detail }));
    win.dispatchEvent(new CustomEvent(BRIEF_AT_EVENT, { detail }));
  }
  return true;
}
