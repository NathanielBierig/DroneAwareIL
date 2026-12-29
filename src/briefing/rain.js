// Rain for the briefing, read from the weather codes in airport reports. Pure.
// A METAR's codes are what is seen now; its trend and the TAF are forecasts.
// A report that cannot tell is "no data", never dry.
import { msg, t } from './i18nText.js';

const HOUR_MS = 3_600_000;
const PRECIPITATION = 'DZ|RA|SN|SG|IC|PL|GR|GS|UP';
const CODE = new RegExp(
  `^[+-]?(VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:${PRECIPITATION})*)$`,
);
const RECENT = new RegExp(`^RE(?:SH|TS|FZ)?(?:${PRECIPITATION})*$`);

/** Worst first. */
const KINDS = ['storm', 'ice', 'rain', 'nearby'];
const worstOf = (kinds) => KINDS.find((kind) => kinds.includes(kind)) ?? null;

/** What one weather code means for a drone, or null (mist, dust, wind...). */
function kindOf(code) {
  const [, nearby, form, falling] = CODE.exec(code) ?? [];
  if (form === 'TS') return 'storm';
  if (form === 'BL' || form === 'DR') return null; // lifted from the ground
  if (!falling && form !== 'SH') return null;
  if (nearby) return 'nearby';
  if (form === 'FZ' || /SN|SG|IC|PL|GR|GS/.test(falling)) return 'ice';
  return 'rain';
}

/** The worst kind in a group of codes ("TSRA BR"), or null when none is wet. */
export const rainIn = (codes) =>
  worstOf(
    String(codes ?? '')
      .split(/\s+/)
      .map(kindOf),
  );

/**
 * What a raw METAR says about rain.
 * @param {string|null|undefined} raw
 * @returns {{known: boolean, kind: string|null, recent: boolean,
 *   trend: string|null}} `known` is false when the report cannot tell: no text,
 *   or an automatic station whose weather sensor gives nothing ("//")
 */
export function rainFromMetar(raw) {
  const [report, ...remarks] = String(raw ?? '').split(/\sRMK\b/);
  const [body, ...trend] = report.split(/\s(?=(?:TEMPO|BECMG|NOSIG)\b)/);
  const codes = body.trim().split(/\s+/);
  const kind = rainIn(body);
  const noSensor =
    codes.includes('//') || /\b(?:PWINO|TSNO)\b/.test(remarks.join(' '));
  return {
    known: kind !== null || (codes.length > 2 && !noSensor),
    kind,
    recent: codes.some((code) => RECENT.test(code)),
    trend: rainIn(trend.join(' ')),
  };
}

const NOW_TEXT = {
  storm: msg('A thunderstorm is reported now.'),
  ice: msg('Snow, hail or freezing rain is reported now.'),
  rain: msg('Rain is reported now.'),
  nearby: msg('Showers are reported near the station.'),
};
const FORECAST_TEXT = {
  storm: msg('Forecast: thunderstorms are possible within {hours} hours.'),
  ice: msg(
    'Forecast: snow, hail or freezing rain is possible within {hours} hours.',
  ),
  rain: msg('Forecast: rain is possible within {hours} hours.'),
};

/** Chance of rain that counts as rain ahead: a TAF gives PROB30 the same weight. */
const RAIN_CHANCE = 30;
/** Less than this in an hour is a trace. */
const RAIN_MM = 0.1;

/** What a forecast hour means for a drone (WMO weather codes), or null. */
function kindOfHour({ mm, chance, code }) {
  if (code >= 95) return 'storm';
  if ([56, 57, 66, 67, 71, 73, 75, 77, 85, 86].includes(code)) return 'ice';
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
  return mm >= RAIN_MM || chance >= RAIN_CHANCE ? 'rain' : null;
}

/**
 * The model's rain at the spot in the next hours.
 * @param {{from: number, to: number, mm: number|null, chance: number|null,
 *   code: number|null}[]|null|undefined} rows
 * @returns {null | {kind: string|null, chance: number|null, from: number|null,
 *   complete: boolean}} null without any usable hour. `from` is when the first
 *   wet hour starts, never before now. Without `complete` a dry answer means
 *   nothing: some hours are missing.
 */
export function spotRain(rows, now, hours) {
  const end = now + hours * HOUR_MS;
  const inWindow = (rows ?? []).filter(
    (h) =>
      h.to > now &&
      h.from < end &&
      (Number.isFinite(h.mm) || Number.isFinite(h.code)),
  );
  if (!inWindow.length) return null;
  const wet = inWindow.filter(kindOfHour);
  const chances = inWindow.map((h) => h.chance).filter(Number.isFinite);
  const covered = (at) => inWindow.some((h) => h.from <= at && at < h.to);
  const instants = [end - 1];
  for (let at = now; at < end; at += HOUR_MS) instants.push(at);
  return {
    kind: worstOf(wet.map(kindOfHour)),
    chance: chances.length ? Math.max(...chances) : null,
    from: wet.length
      ? Math.max(now, Math.min(...wet.map((h) => h.from)))
      : null,
    complete: instants.every(covered),
  };
}

const SPOT_TEXT = {
  storm: msg(
    'Forecast: thunderstorms are possible at this spot within {hours} hours.',
  ),
  ice: msg(
    'Forecast: snow, hail or freezing rain is possible at this spot within {hours} hours.',
  ),
  rain: msg('Forecast: rain is possible at this spot within {hours} hours.'),
};

/** "up to 90% chance", or what stands in for it. */
export const chanceText = (chance) =>
  chance === null
    ? t('chance not given')
    : t('up to {percent}% chance', { percent: Math.round(chance) });

/** "from now" or "in about 3 h": when the first wet hour starts. */
function startText(from, now) {
  const ahead = Math.round((from - now) / HOUR_MS);
  return ahead < 1
    ? t('from this hour')
    : t('starting in about {hours} h', { hours: ahead });
}

/** The reason for the spot's own forecast, or null when it cannot say. */
export function spotRainReason(spot, now, hours) {
  if (!spot || (!spot.kind && !spot.complete)) return null;
  const model = t('weather model for this spot');
  const chance = chanceText(spot.chance);
  return {
    id: spot.kind ? 'forecast-spot-rain-caution' : 'forecast-spot-rain-ok',
    component: 'forecast',
    severity: spot.kind ? 'caution' : 'ok',
    text: spot.kind
      ? t(SPOT_TEXT[spot.kind], { hours })
      : t(
          'Forecast: no rain is expected at this spot for the next {hours} hours.',
          { hours },
        ),
    evidence: [
      ...(spot.kind ? [startText(spot.from, now)] : []),
      chance,
      model,
    ].join(', '),
  };
}

/** The reason for a fresh, near report. `where` is its "LLBG, 12 km away". */
export function rainReason(raw, where, profile) {
  const { known, kind, recent } = rainFromMetar(raw);
  const reason = (id, severity, text) => ({
    id,
    component: 'weather',
    severity,
    text,
    evidence: where,
  });
  if (!known)
    return reason(
      'rain-no-data',
      'no-data',
      t('The report cannot tell if it is raining. That does not mean dry.'),
    );
  if (kind === 'nearby')
    return reason('rain-nearby', 'caution', t(NOW_TEXT.nearby));
  if (kind === 'rain' && profile?.rain === 'caution')
    return reason(
      'rain-caution',
      'caution',
      `${t(NOW_TEXT.rain)} ${t('Some larger aircraft are built for rain, so this is a caution, not a stop. Check yours.')}`,
    );
  if (kind) return reason(`${kind}-no-go`, 'no-go', t(NOW_TEXT[kind]));
  return reason(
    'rain-ok',
    'ok',
    recent
      ? t('Rain ended within the last hour. More can follow.')
      : t('No rain is reported at the station. A local shower can be missed.'),
  );
}

/**
 * The forecast reason, or null when no rain is forecast. The worst of the TAF
 * periods in the window and the two-hour trend at the end of the METAR.
 * @param {{periods?: object[], issued?: string, trend?: string|null,
 *   where?: string, now: number, hours: number}} forecast
 */
export function rainForecastReason({
  periods = [],
  issued,
  trend = null,
  where,
  now,
  hours,
}) {
  const end = now + hours * HOUR_MS;
  const taf = worstOf(
    periods
      .filter((p) => p.to > now && p.from < end)
      .map((p) => rainIn(p.weather)),
  );
  const worst = worstOf([taf, trend]);
  if (!worst) return null;
  const kind = worst === 'nearby' ? 'rain' : worst;
  return {
    id: 'forecast-rain-caution',
    component: 'forecast',
    severity: 'caution',
    text: t(FORECAST_TEXT[kind], { hours }),
    evidence:
      taf === worst
        ? issued
        : t('short forecast in the report from {where}', { where }),
  };
}
