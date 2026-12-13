/**
 * The Live Signals rows in the orbital view. Orbit feeds no Contacts
 * snapshot, so the rows are built here, the way the aircraft rows are built
 * from one (src/ui/cockpitSignals.js): the TRACK ACQUIRED row, a RETURN row
 * to the satellite ridden before, and the nearest satellites (a row rides
 * it). Mapped military sites are never listed (hard rule, ticket 26). Five
 * rows at most, with stable keys, rebuilt on their own clock. Bound to the
 * Cockpit controller.
 */
import { t } from '../i18n/index.js';
import { ORBITAL_REACH_REFRESH_MS } from '../cockpitOrbitalFocus.js';
import { bearingBetweenCoordinates, relativeBearing } from '../cockpitMath.js';
import { formatCockpitDistance } from './cockpitPresentation.js';
import {
  orbitalNearbySatellites,
  previousOrbitalSatellite,
} from './cockpitOrbitalSatellites.js';

/** The most rows Live Signals shows, as for aircraft. */
const SIGNAL_ROWS = 5;

function inOrbit(controller) {
  return (
    controller.active &&
    !controller.destroyed &&
    controller.subjectKind === 'satellite' &&
    Boolean(controller.orbital)
  );
}

/** Where another satellite is, from the top of the frame, worded. */
function bearingWords(info, satellite) {
  const bearing = bearingBetweenCoordinates(
    info.latitude,
    info.longitude,
    satellite.latitude,
    satellite.longitude,
  );
  // Relative to the top of the frame: the ground track, or north.
  const relative = relativeBearing(
    bearing,
    Number.isFinite(info.groundTrackDeg) ? info.groundTrackDeg : 0,
  );
  if (relative === null) return t('BRG —');
  if (Math.abs(relative) < 8) return t('AHEAD');
  return t('{side} {angle}', {
    side: relative < 0 ? t('L') : t('R'),
    angle: `${String(Math.round(Math.abs(relative))).padStart(3, '0')}°`,
  });
}

/** The ids the rows of one layer show now, in their order. */
function shownIds(controller, layerId, keyPrefix) {
  return controller.signalItems
    .filter((item) => item.key.startsWith(keyPrefix))
    .filter((item) => item.target?.layerId === layerId)
    .map((item) => String(item.target.id));
}

/**
 * Order rows so those already shown keep their places while they still
 * qualify; new ones fill after them, nearest first. Sites pass under a low
 * orbit in seconds: re-sorting by angle every beat would move a row away
 * from the pointer reaching for it.
 * @param {Array<object>} entries Nearest first.
 * @param {(entry: object) => string} keyOf
 * @param {Array<string>} shown Ids shown now, in order.
 * @param {string|null} [first] An id that goes first (the focused site).
 */
function stickyOrder(entries, keyOf, shown, first = null) {
  const byKey = new Map(entries.map((entry) => [keyOf(entry), entry]));
  const ordered = [];
  const take = (key) => {
    const entry = byKey.get(key);
    if (!entry) return;
    ordered.push(entry);
    byKey.delete(key);
  };
  if (first !== null) take(first);
  for (const key of shown) take(key);
  for (const entry of entries) take(keyOf(entry));
  return ordered;
}

/** The satellite rows: RETURN to the one before, then the nearest. */
function satelliteRows(info) {
  const state = this.orbital;
  state.satelliteNames ??= new Map();
  state.satelliteNames.set(String(info.noradId), info.name);
  const rows = [];
  const back = previousOrbitalSatellite.call(this);
  if (back !== null) {
    const name = state.satelliteNames.get(String(back)) ?? String(back);
    rows.push({
      key: `satellite-return:${back}`,
      tone: 'nearby',
      title: t('RETURN · {name}', { name }),
      detail: t('PREVIOUS SATELLITE'),
      target: {
        layerId: 'satellites',
        id: String(back),
        label: t('Return to {name}', { name }),
      },
    });
  }
  // Measured only once the camera is on the ridden satellite.
  const measured = !state.hop && !state.awaitingFrame;
  const nearby = measured
    ? stickyOrder(
        orbitalNearbySatellites.call(this),
        (satellite) => String(satellite.id),
        shownIds(this, 'satellites', 'satellite:'),
      )
    : [];
  for (const satellite of nearby) {
    if (back !== null && String(satellite.id) === String(back)) continue;
    const name = String(satellite.label ?? satellite.id);
    state.satelliteNames.set(String(satellite.id), name);
    rows.push({
      key: `satellite:${satellite.id}`,
      tone: 'nearby',
      title: name,
      detail: [
        t('SATELLITE'),
        bearingWords(info, satellite),
        formatCockpitDistance(satellite.distanceM),
      ].join(' · '),
      target: {
        layerId: 'satellites',
        id: String(satellite.id),
        label: t('Ride {name}', { name }),
      },
    });
  }
  return rows;
}

/**
 * Rebuild the orbital Live Signals rows now: after a focus change, a
 * satellite switch, or on their clock. TRACK ACQUIRED stays first.
 */
export function refreshOrbitalSignals() {
  if (!inOrbit(this)) return;
  const info = this.lastSubjectInfo;
  if (info?.kind !== 'satellite') return;
  this.orbital.signalsMs = performance.now();
  const previous = new Map(this.signalItems.map((item) => [item.key, item]));
  const rows = [];
  const track = this.signalItems.find((item) => item.key === 'track');
  if (track) rows.push(track);
  const satellites = satelliteRows.call(this, info);
  rows.push(...satellites.slice(0, SIGNAL_ROWS - rows.length));
  const now = Date.now();
  this.signalItems = rows.map((row) => ({
    ...row,
    timestamp: previous.get(row.key)?.timestamp ?? row.timestamp ?? now,
  }));
  this.signalSignatures.clear();
  this.publishCockpitSignals();
}

/**
 * The rows' clock: rebuild once every ORBITAL_REACH_REFRESH_MS.
 * @param {number} nowMs
 */
export function updateOrbitalSignals(nowMs) {
  const state = this.orbital;
  if (!state) return;
  if (nowMs - (state.signalsMs ?? -Infinity) < ORBITAL_REACH_REFRESH_MS) return;
  refreshOrbitalSignals.call(this);
}

/**
 * A click on an orbital row: a satellite row rides that satellite (RETURN
 * goes back).
 * @param {string} layerId
 * @param {string} id
 * @returns {boolean} True in orbit, where the row is this module's.
 */
export function handleOrbitalSignalClick(layerId, id) {
  if (!inOrbit(this)) return false;
  if (layerId === 'satellites') this.rideOrbitalSatellite(id);
  return true;
}
