/**
 * Reads the GPS L1 signal strength out of a compressed observation file.
 *
 * Fixed GNSS receivers publish RINEX files, packed with the Hatanaka scheme
 * (CRINEX): each number is stored as a difference from the line before it, so
 * every field has to be followed even though only one of them is wanted.
 * Handles CRINEX 1 (RINEX 2) and CRINEX 3 (RINEX 3).
 */

/** Text differences: a space keeps the old character, `&` blanks it. */
export function applyTextDiff(previous, diff) {
  let out = '';
  const length = Math.max(previous.length, diff.length);
  for (let i = 0; i < length; i++) {
    const c = diff[i] ?? ' ';
    if (c === ' ') out += previous[i] ?? ' ';
    else out += c === '&' ? ' ' : c;
  }
  return out;
}

/** Follow one number: `3&123` restarts it, a bare number is a difference. */
function follow(state, field) {
  const at = field.indexOf('&');
  if (at >= 0) {
    const order = Number(field.slice(0, at));
    const value = Number(field.slice(at + 1));
    if (!Number.isInteger(order) || !Number.isFinite(value)) return null;
    return { max: order, order: 0, parts: [value] };
  }
  const diff = Number(field);
  if (!state || !Number.isFinite(diff)) return null;
  if (state.order < state.max) state.order += 1;
  state.parts[state.order] = diff;
  for (let k = state.order; k > 0; k--) state.parts[k - 1] += state.parts[k];
  return state;
}

function readHeader(lines) {
  const version = Number(lines[0]?.slice(0, 20));
  if (!/CRINEX VERS/.test(lines[0] ?? '') || ![1, 3].includes(version))
    throw new Error('not_crinex');
  const types = {}; // satellite system -> list of observation codes
  const all = [];
  let system = null;
  for (let i = 2; i < lines.length; i++) {
    const label = lines[i].slice(60).trim();
    const body = lines[i].slice(0, 60);
    if (label === '# / TYPES OF OBSERV')
      all.push(...body.slice(6).trim().split(/\s+/));
    else if (label === 'SYS / # / OBS TYPES') {
      if (body[0] !== ' ') types[(system = body[0])] = [];
      types[system].push(...body.slice(6).trim().split(/\s+/));
    } else if (label === 'END OF HEADER')
      return { version, next: i + 1, typesOf: (s) => types[s] ?? all };
  }
  throw new Error('no_header_end');
}

function epochTime(text, version) {
  const n = text
    .slice(version === 1 ? 0 : 1, 29)
    .trim()
    .split(/\s+/)
    .map(Number);
  const year = version === 1 ? 2000 + n[0] : n[0];
  return Date.UTC(year, n[1] - 1, n[2], n[3], n[4], Math.round(n[5]));
}

/**
 * @param {string} text the unzipped CRINEX file
 * @returns {{at: number, signals: Map<string, number>}[]} one entry an epoch:
 *   GPS time in ms, and C/N0 in dB-Hz by satellite ("G07"). A satellite with
 *   no L1 value is left out.
 */
export function readGpsSignals(text) {
  const lines = text.split(/\r?\n/);
  const { version, next, typesOf } = readHeader(lines);
  const wanted = version === 1 ? ['S1'] : ['S1C', 'S1W', 'S1X'];
  const gps = typesOf('G');
  const wantedAt = gps.indexOf(wanted.find((code) => gps.includes(code)));
  if (wantedAt < 0) throw new Error('no_l1_signal_strength');
  const listAt = version === 1 ? 32 : 41;
  const epochs = [];
  let epochText = '';
  let states = new Map(); // satellite -> states of its fields
  let i = next;
  while (i < lines.length) {
    const line = lines[i++];
    if (!line) continue;
    const restart = line[0] === (version === 1 ? '&' : '>');
    if (!restart && !epochText) continue;
    epochText = restart
      ? version === 1
        ? ` ${line.slice(1)}`
        : line
      : applyTextDiff(epochText, line);
    if (restart) states = new Map();
    const count = Number(
      epochText.slice(version === 1 ? 29 : 32, version === 1 ? 32 : 35),
    );
    if (Number(epochText[version === 1 ? 28 : 31]) > 1) {
      i += count; // header or event lines, copied as they are
      epochText = '';
      continue;
    }
    i += 1; // receiver clock line
    const signals = new Map();
    const seen = new Map();
    for (let k = 0; k < count; k++) {
      const satellite = epochText
        .slice(listAt + 3 * k, listAt + 3 * k + 3)
        .replace(' ', '0');
      const system = satellite[0] === '0' ? 'G' : satellite[0];
      const fields = (lines[i++] ?? '').split(' ');
      const old = states.get(satellite) ?? [];
      const now = typesOf(system).map((_, f) =>
        fields[f] ? follow(old[f], fields[f]) : null,
      );
      seen.set(satellite, now);
      const value = system === 'G' ? now[wantedAt]?.parts[0] : null;
      if (value > 0) signals.set(`G${satellite.slice(1)}`, value / 1000);
    }
    states = seen;
    epochs.push({ at: epochTime(epochText, version), signals });
  }
  return epochs;
}

/**
 * The receiver and antenna a file came from. A swap changes what is normal,
 * so a reading is only judged against a normal learned on the same pair.
 */
export function readEquipment(text) {
  const of = (label) => {
    const at = text.indexOf(label);
    const line = text.slice(text.lastIndexOf('\n', at) + 1, at);
    return at < 0 ? '' : line.slice(20, 40).trim().replace(/\s+/g, ' ');
  };
  return `${of('REC # / TYPE / VERS')} | ${of('ANT # / TYPE')}`;
}
