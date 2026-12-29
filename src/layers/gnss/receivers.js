/**
 * @module layers/gnss/receivers
 * @description Fixed ground receivers beside the GNSS hexes. The hexes come
 * from aircraft, so they are empty where no aircraft reports; these three
 * antennas record their own signal every day. Each marker is one antenna: no
 * circle or shading, because a receiver near the ground says little about
 * places over the horizon. It never changes a hex.
 */
import { drawOf } from '../../render/rendererOf.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import { formatNumber, msg, t } from '../../i18n/index.js';
import { RECEIVERS } from '../../sources/groundReceivers/stations.js';
import { GNSS_VIOLET } from './look.js';
import { recentDateText, featuredDateText } from './recentDayText.js';

export const GNSS_RECEIVER_CARD_SOURCE_ID = 'gnss-receiver';
const REFRESH_MS = 30 * 60_000;
const SIZE_PX = 28;
/** A tap this far from the marker still means the marker. */
const TAP_PX = 24;
const EARTH_M = 6_371_000;

const NAMES = Object.freeze({
  BSHM: msg('Haifa'),
  DRAG: msg('Metzoke Dragot, Dead Sea'),
  RAMO: msg('Mitzpe Ramon'),
});

const ACCENTS = Object.freeze({
  weak: GNSS_VIOLET.high,
  normal: '#e5e7eb',
  'no-data': '#94a3b8',
});

/** `weak`, `normal` or `no-data` for a day of hours, or for one hour of it. */
export function receiverState(hours, hour = null) {
  const seen = (hour === null ? (hours ?? []) : [hours?.[hour]]).filter(
    Number.isFinite,
  );
  if (!seen.length) return 'no-data';
  return seen.some((minutes) => minutes > 0) ? 'weak' : 'normal';
}

/** "05–15, 18": runs of weak hours, so a long day stays one short line. */
export function weakHoursText(hours) {
  const two = (n) => String(n).padStart(2, '0');
  const runs = [];
  hours.forEach((minutes, hour) => {
    if (!(minutes > 0)) return;
    const last = runs.at(-1);
    if (last?.[1] === hour - 1) last[1] = hour;
    else runs.push([hour, hour]);
  });
  return runs
    .map(([a, b]) => `${two(a)}:00–${two((b + 1) % 24)}:00`)
    .join(', ');
}

/** The words of one receiver's card. `day` is null when no file was found. */
export function receiverWords({ id, day, hours, hour = null, recorded }) {
  const place = t(NAMES[id]);
  const state = receiverState(hours, hour);
  const titles = {
    weak: msg('Ground receiver, {place}: weak GPS signal'),
    normal: msg('Ground receiver, {place}: usual GPS signal'),
    'no-data': msg('Ground receiver, {place}: no data'),
  };
  const details = [];
  if (!day || receiverState(hours) === 'no-data')
    details.push(
      recorded
        ? t('No file from this receiver for this day. Not the same as clear.')
        : t(
            'No file from this receiver in the last 3 days. Not the same as clear.',
          ),
    );
  else {
    const seen = hours.filter(Number.isFinite);
    const weak = seen.filter((minutes) => minutes > 0).length;
    const date = recorded ? featuredDateText(day) : recentDateText(day);
    details.push(
      weak
        ? t(
            '{date}: weaker than usual in {weak} of {hours} hours ({when} UTC).',
            {
              date,
              weak: formatNumber(weak),
              hours: formatNumber(seen.length),
              when: weakHoursText(hours),
            },
          )
        : t('{date}: no weak hour in {hours} hours of data. Not a clearance.', {
            date,
            hours: formatNumber(seen.length),
          }),
    );
    if (!recorded)
      details.push(t('Published once a day, so this is not live.'));
  }
  details.push(
    t(
      'One fixed antenna, not the area around it. An interference indicator, not a cause. Awareness only, not for flight decisions. Data: IGS.',
    ),
  );
  return { title: t(titles[state], { place }), details, state };
}

/** A mast with waves: filled violet when weak, dashed when there is no data. */
function markerSvg(state) {
  const weak = state === 'weak';
  const none = state === 'no-data';
  const ink = weak ? '#ffffff' : none ? '#94a3b8' : '#e5e7eb';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="68" height="68" viewBox="0 0 34 34">' +
    `<rect x="3" y="3" width="28" height="28" rx="7" fill="${weak ? GNSS_VIOLET.high : '#0b0f17'}" fill-opacity="${weak ? 1 : 0.85}" stroke="${ink}" stroke-width="1.8"${none ? ' stroke-dasharray="4 3"' : ''}/>` +
    `<g fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round">` +
    '<path d="M17 15v10M13 25h8"/>' +
    (none
      ? '<path d="M12 9l10 10"/>'
      : '<path d="M12.6 16.4a6 6 0 0 1 0-7.4M21.4 9a6 6 0 0 1 0 7.4"/>') +
    `</g><circle cx="17" cy="12.7" r="2" fill="${ink}"/></svg>`
  );
}

function metresBetween(a, b) {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return EARTH_M * Math.hypot(x, (b.lat - a.lat) * rad);
}

/**
 * The markers and their card. The GNSS layer owns it: it passes on the switch,
 * the replay and the clicks.
 * @param {{loadLive: () => Promise<object>, loadRecorded: () => Promise<object>,
 *   overlayHost?: object, now?: () => number}} options
 */
export function createReceiverMarkers({
  loadLive,
  loadRecorded,
  overlayHost = null,
  now = () => Date.now(),
}) {
  let icons = null;
  let on = false;
  let live = null; // id -> {day, hours}
  let recorded = null; // day -> id -> hours
  let replay = null;
  let askedAt = -Infinity;
  let open = null; // the receiver whose card shows

  /** What each marker shows now, or [] when there is nothing honest to show. */
  function readings() {
    if (replay) {
      const day = recorded?.[replay.day];
      if (!day) return [];
      return RECEIVERS.map(({ id }) => ({
        id,
        day: replay.day,
        hours: day[id],
        hour: replay.hour,
        recorded: true,
      }));
    }
    return live
      ? RECEIVERS.map(({ id }) => ({ id, day: null, hours: null, ...live[id] }))
      : [];
  }

  function showCard(id) {
    const reading = on && readings().find((entry) => entry.id === id);
    if (!reading && !open) return;
    open = reading ? id : null;
    const place = RECEIVERS.find((entry) => entry.id === id);
    const words = reading && receiverWords(reading);
    overlayHost?.setEntries(
      GNSS_RECEIVER_CARD_SOURCE_ID,
      reading
        ? [
            {
              id: `gnss-receiver-card:${id}`,
              selected: true,
              interactive: false,
              title: words.title,
              details: words.details,
              accent: ACCENTS[words.state],
              priority: Number.MAX_SAFE_INTEGER,
              gapPx: 15,
              verticalOnly: true,
              onDismiss: () => {
                open = null;
              },
              placement: 'below',
              edgeFade: 'none',
              position: fromDegrees(place.lon, place.lat),
            },
          ]
        : [],
      { cohortLimit: 1, collisionCapacity: 1, moving: false },
    );
  }

  function draw() {
    if (!icons) return;
    icons.show = on;
    icons.set(
      readings().map(({ id, hours, hour = null }) => {
        const { lat, lon } = RECEIVERS.find((entry) => entry.id === id);
        return {
          id: `gnss-receiver:${id}`,
          pos: { lon, lat },
          height: 'clampGround',
          image: { svg: markerSvg(receiverState(hours, hour)) },
          size: [SIZE_PX, SIZE_PX],
          pickable: false,
          disableDepthTest: Infinity,
        };
      }),
    );
    if (open) showCard(open);
  }

  async function refresh() {
    if (!on || replay || now() - askedAt < REFRESH_MS) return;
    askedAt = now();
    try {
      const { receivers } = await loadLive();
      live = Object.fromEntries(
        receivers.map(({ id, day, hours }) => [id, { day, hours }]),
      );
    } catch (error) {
      // Old readings keep their date on the card; without any, no markers.
      console.warn('[Data:GNSS] ground receivers:', error);
      askedAt = now() - REFRESH_MS + 60_000;
    }
    draw();
  }

  return {
    init(viewer, id) {
      icons = drawOf(viewer).icons({ id, horizonCull: true, show: false });
    },
    setOn(value) {
      on = value;
      if (!on) showCard(null);
      draw();
      void refresh();
    },
    refresh,
    async setReplay(state) {
      replay = state;
      if (state && !recorded) recorded = await loadRecorded().catch(() => null);
      draw();
      void refresh();
    },
    /** Open the card of the marker at a point; true when there was one. */
    click(at, cameraHeightM) {
      const metresPerPx = (cameraHeightM ?? 0) * 0.0012;
      const hit =
        at &&
        readings().find(
          ({ id }) =>
            metresBetween(
              at,
              RECEIVERS.find((entry) => entry.id === id),
            ) <=
            TAP_PX * metresPerPx,
        );
      showCard(hit?.id ?? null);
      return Boolean(hit);
    },
    reword: () => open && showCard(open),
    readings,
    destroy() {
      icons?.dispose();
      icons = null;
    },
  };
}
