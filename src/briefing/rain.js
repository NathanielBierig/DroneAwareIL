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
