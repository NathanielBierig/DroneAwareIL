/**
 * The two things a short share link carries beside the camera (issue 115): the
 * spot the sharer asked to be briefed on, and the recorded day and hour they
 * were watching. Anyone can write a link, so both are checked here. They travel
 * in the link only: never in the address bar, never in storage.
 */
import { inRegion } from '../config/region.js';

const DAY_MS = 86_400_000;
const REPLAY_HOURS = 24;

/** "2023-10-16" as whole days since 1970, or null for no real calendar day. */
export function dayNumber(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (!(ms >= 0) || new Date(ms).toISOString().slice(0, 10) !== day)
    return null;
  return ms / DAY_MS;
}

function dayText(number) {
  const date = new Date(number * DAY_MS);
  return Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 10)
    : null;
}

/**
 * What a decoded link asks for: null for a link that carries neither (every old
 * one), `{bad: true}` when anything it carries cannot be used (then none of it
 * is), else `{spot, replay}` with either possibly null. Whether the day is one
 * the site still holds is only known when it is loaded.
 */
export function readLinkView(state) {
  const { spotLat, spotLon, replayDay, replayHour } = state ?? {};
  const hasSpot = spotLat != null || spotLon != null;
  const hasReplay = replayDay != null || replayHour != null;
  if (!hasSpot && !hasReplay) return null;
  let spot = null;
  if (hasSpot) {
    if (spotLat == null || spotLon == null || !inRegion(spotLat, spotLon))
      return { bad: true };
    spot = { lat: spotLat, lon: spotLon };
  }
  let replay = null;
  if (hasReplay) {
    const day = replayDay == null ? null : dayText(replayDay);
    if (
      dayNumber(day) === null ||
      !Number.isInteger(replayHour) ||
      replayHour < 0 ||
      replayHour >= REPLAY_HOURS
    )
      return { bad: true };
    replay = { day, hour: replayHour };
  }
  return { spot, replay };
}
