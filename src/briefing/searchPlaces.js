import osmPlaces from '../data/places/osmPlaces.json' with { type: 'json' };

/**
 * The hand-checked part of the sidebar search: 40 civil cities and towns across
 * Israel, the West Bank and Gaza, with their common spellings. `ALL_PLACES`
 * below adds every other town, village and hamlet (owner request 2026-12-28). Coordinates are the OpenStreetMap place nodes (ODbL, credit
 * "OpenStreetMap contributors", Geofabrik extract of 2026-11-28; docs/sources.md),
 * read by script, not typed from memory. Plain place names only.
 *
 * A separate list from `PLACES` in places.js: that one drives the dropdown and
 * "Near X (n km)" in briefings and must not change with the search.
 *
 * `aka` spellings are found from their first letters too, like the names.
 * `also` spellings are found only when typed in full, so that "עיר" (city) or
 * "kh" does not move the map.
 */
export const SEARCH_PLACES = Object.freeze(
  [
    {
      id: 'jerusalem',
      name: 'Jerusalem',
      he: 'ירושלים',
      lat: 31.7788,
      lon: 35.2258,
      aka: ['al quds', 'yerushalayim'],
    },
    {
      id: 'tel-aviv',
      name: 'Tel Aviv',
      he: 'תל אביב',
      lat: 32.0853,
      lon: 34.7818,
      aka: ['tel aviv yafo', 'tel aviv-jaffa', 'jaffa', 'yafo'],
      also: ['יפו', 'תל אביב יפו', 'ת״א'],
    },
    { id: 'haifa', name: 'Haifa', he: 'חיפה', lat: 32.8191, lon: 34.9984 },
    {
      id: 'be-er-sheva',
      name: "Be'er Sheva",
      he: 'באר שבע',
      lat: 31.2457,
      lon: 34.7925,
      aka: ['beersheba', 'beer sheba', 'beer sheva'],
    },
    {
      id: 'eilat',
      name: 'Eilat',
      he: 'אילת',
      lat: 29.5569,
      lon: 34.9498,
      aka: ['elat'],
    },
    {
      id: 'netanya',
      name: 'Netanya',
      he: 'נתניה',
      lat: 32.3286,
      lon: 34.8566,
      also: ['natanya', 'nathanya'],
    },
    { id: 'ashdod', name: 'Ashdod', he: 'אשדוד', lat: 31.7977, lon: 34.653 },
    {
      id: 'ashkelon',
      name: 'Ashkelon',
      he: 'אשקלון',
      lat: 31.6654,
      lon: 34.565,
      aka: ['ashqelon'],
    },
    {
      id: 'rishon-lezion',
      name: 'Rishon LeZion',
      he: 'ראשון לציון',
      lat: 31.9636,
      lon: 34.8101,
      aka: ['rishon le zion', 'rishon'],
      also: ['rishon le tsiyon', 'ראשל״צ'],
    },
    {
      id: 'petah-tikva',
      name: 'Petah Tikva',
      he: 'פתח תקווה',
      lat: 32.0878,
      lon: 34.886,
      aka: ['petach tikva', 'petah tiqwa'],
      also: ['petah tiqva', 'petach tikvah', 'petah tikvah', 'פתח תקוה'],
    },
    { id: 'holon', name: 'Holon', he: 'חולון', lat: 32.0193, lon: 34.7804 },
    {
      id: 'rehovot',
      name: 'Rehovot',
      he: 'רחובות',
      lat: 31.8953,
      lon: 34.8106,
      also: ['rehovoth'],
    },
    {
      id: 'herzliya',
      name: 'Herzliya',
      he: 'הרצליה',
      lat: 32.1656,
      lon: 34.8469,
      aka: ['herzlia'],
      also: ['herzliyya', 'הרצלייה'],
    },
    {
      id: 'kfar-saba',
      name: 'Kfar Saba',
      he: 'כפר סבא',
      lat: 32.1773,
      lon: 34.9075,
      aka: ['kfar sava'],
      also: ['kefar sava'],
    },
    {
      id: 'ra-anana',
      name: "Ra'anana",
      he: 'רעננה',
      lat: 32.186,
      lon: 34.8678,
      aka: ['raanana'],
    },
    {
      id: 'hadera',
      name: 'Hadera',
      he: 'חדרה',
      lat: 32.437,
      lon: 34.9198,
      also: ['khadera'],
    },
    {
      id: 'nazareth',
      name: 'Nazareth',
      he: 'נצרת',
      lat: 32.7066,
      lon: 35.3049,
      aka: ['nasra', 'natseret'],
    },
    {
      id: 'tiberias',
      name: 'Tiberias',
      he: 'טבריה',
      lat: 32.7938,
      lon: 35.5329,
      aka: ['tveria'],
      also: ['tveriya', 'teverya', 'טבריא'],
    },
    {
      id: 'safed',
      name: 'Safed',
      he: 'צפת',
      lat: 32.9662,
      lon: 35.4962,
      aka: ['tzfat', 'zefat', 'tsfat'],
      also: ['zfat'],
    },
    {
      id: 'acre',
      name: 'Acre',
      he: 'עכו',
      lat: 32.9282,
      lon: 35.0756,
      aka: ['akko', 'acco'],
    },
    {
      id: 'nahariya',
      name: 'Nahariya',
      he: 'נהריה',
      lat: 33.0066,
      lon: 35.0984,
      aka: ['nahariyya', 'nahariah'],
      also: ['nahariyah', 'נהרייה'],
    },
    {
      id: 'karmiel',
      name: 'Karmiel',
      he: 'כרמיאל',
      lat: 32.9159,
      lon: 35.2934,
      also: ['carmiel'],
    },
    {
      id: 'afula',
      name: 'Afula',
      he: 'עפולה',
      lat: 32.6076,
      lon: 35.2891,
      also: ['afulah'],
    },
    {
      id: 'kiryat-shmona',
      name: 'Kiryat Shmona',
      he: 'קריית שמונה',
      lat: 33.2075,
      lon: 35.5708,
      aka: ['qiryat shemona', 'kiryat shemona'],
      also: ['qiryat shmona', 'kiryat shmonah', 'קרית שמונה'],
    },
    {
      id: 'beit-she-an',
      name: "Beit She'an",
      he: 'בית שאן',
      lat: 32.4967,
      lon: 35.4973,
      aka: ['beit shean', 'bet shean'],
      also: ['beth shean'],
    },
    { id: 'dimona', name: 'Dimona', he: 'דימונה', lat: 31.0687, lon: 35.0367 },
    { id: 'arad', name: 'Arad', he: 'ערד', lat: 31.2612, lon: 35.2146 },
    {
      id: 'mitzpe-ramon',
      name: 'Mitzpe Ramon',
      he: 'מצפה רמון',
      lat: 30.612,
      lon: 34.8012,
      aka: ['mitspe ramon'],
      also: ['mizpe ramon'],
    },
    {
      id: 'sderot',
      name: 'Sderot',
      he: 'שדרות',
      lat: 31.5265,
      lon: 34.597,
      also: ['sederot'],
    },
    {
      id: 'beit-shemesh',
      name: 'Beit Shemesh',
      he: 'בית שמש',
      lat: 31.7462,
      lon: 34.9887,
      aka: ['bet shemesh'],
      also: ['beth shemesh'],
    },
    {
      id: 'modi-in',
      name: "Modi'in",
      he: 'מודיעין',
      lat: 31.9086,
      lon: 35.0069,
      aka: ['modiin', 'modiin maccabim reut'],
      also: ['מודיעין מכבים רעות'],
    },
    {
      id: 'ramallah',
      name: 'Ramallah',
      he: 'רמאללה',
      lat: 31.9031,
      lon: 35.1952,
      also: ['רמאלה', 'רמללה'],
    },
    {
      id: 'nablus',
      name: 'Nablus',
      he: 'שכם',
      lat: 32.2205,
      lon: 35.2568,
      aka: ['shechem', 'nabulus'],
      also: ['נבלוס'],
    },
    {
      id: 'hebron',
      name: 'Hebron',
      he: 'חברון',
      lat: 31.5289,
      lon: 35.0945,
      aka: ['al khalil'],
    },
    {
      id: 'jericho',
      name: 'Jericho',
      he: 'יריחו',
      lat: 31.856,
      lon: 35.4598,
      aka: ['ariha'],
    },
    { id: 'jenin', name: 'Jenin', he: 'ג׳נין', lat: 32.4621, lon: 35.2976 },
    {
      id: 'tulkarm',
      name: 'Tulkarm',
      he: 'טולכרם',
      lat: 32.3111,
      lon: 35.0275,
      aka: ['tulkarem'],
    },
    {
      id: 'qalqilya',
      name: 'Qalqilya',
      he: 'קלקיליה',
      lat: 32.1881,
      lon: 34.9679,
      aka: ['qalqiliya'],
      also: ['qalqilyah'],
    },
    {
      id: 'gaza-city',
      name: 'Gaza City',
      he: 'העיר עזה',
      lat: 31.5129,
      lon: 34.4581,
      aka: ['gaza'],
      also: ['עזה', 'עיר עזה'],
    },
    {
      id: 'deir-al-balah',
      name: 'Deir al-Balah',
      he: 'דיר אל-בלח',
      lat: 31.4184,
      lon: 34.3503,
      aka: ['deir el balah', 'deir al balah'],
      also: ['דיר אלבלח'],
    },
  ].map((place) => Object.freeze(place)),
);

/** Every other city, town, village and hamlet, from OpenStreetMap place nodes. */
const MORE_PLACES = osmPlaces.places.map(([name, he, lat, lon, kind, also]) =>
  Object.freeze({
    id: `osm-${lat}-${lon}`,
    name,
    ...(he && { he }),
    lat,
    lon,
    kind,
    also,
  }),
);

/** All the search knows, the hand-checked towns first. */
export const ALL_PLACES = Object.freeze([...SEARCH_PLACES, ...MORE_PLACES]);

/**
 * Lower case, letters and digits only: "Be'er Sheva", "beer-sheva" and
 * "BEERSHEVA" all match. The modifier letters some keyboards type for an
 * apostrophe or a geresh count as punctuation too.
 */
export const normalizeSearch = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]|[\u02b9\u02bb\u02bc]/gu, '');

/**
 * One spelling for the many ways a Hebrew or Arabic name is written: Kiryat and
 * Qiryat, Kfar and Kefar, Tzur and Zur, Beit and Bet, קריית and קרית.
 */
export const soundKey = (text) =>
  normalizeSearch(String(text ?? '').replace(/\bel(?=[\s-])/gi, 'al'))
    .replace(/tz|ts/g, 'z')
    .replace(/kh|ch/g, 'h')
    .replace(/ck|q|c/g, 'k')
    .replace(/th/g, 't')
    .replace(/[vw]/g, 'b')
    .replace(/ei|ey/g, 'e')
    .replace(/y/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/(?<=.)e/g, '')
    .replace(/(\p{L})\1+/gu, '$1')
    .replace(/(?<=..)h$/, '');

/** Each place with its spellings made ready once, on the first search. */
let index = null;
const searchIndex = () =>
  (index ??= ALL_PLACES.map((place, rank) => {
    const shown = [place.name, place.he, ...(place.aka ?? [])].filter(Boolean);
    const all = [...shown, ...(place.also ?? [])];
    return {
      place,
      rank,
      starts: shown.map(normalizeSearch),
      exact: new Set([place.id.replace(/-/g, ''), ...all.map(normalizeSearch)]),
      sounds: [...new Set(all.map(soundKey))],
      words: all.flatMap((name) =>
        name
          .split(/[\s\u05be-]+/)
          .slice(1)
          .map(soundKey),
      ),
    };
  }));

const only = (found) => (found.length === 1 ? found[0].place : null);
const isHandChecked = (row) => row.rank < SEARCH_PLACES.length;

/** The one place with this exact name, or null; a hand-checked town goes first. */
function findByName(key) {
  const found = searchIndex().filter((row) => row.exact.has(key));
  return only(found.filter(isHandChecked)) ?? only(found);
}

/** "Haifa, Israel" or "חיפה ישראל": the country after a town's whole name. */
const COUNTRY_AFTER = /[\s,]+(?:israel|ישראל)[\s.]*$/iu;

/**
 * The place a typed or picked text means, or null. An exact name or other
 * spelling wins, with or without "Israel" after it; then a name that sounds the
 * same; then the start of exactly one name, as written or as it sounds. Never guesses between several.
 * @param {string} text
 * @returns {{id: string, name: string, lat: number, lon: number}|null}
 */
export function findSearchPlace(text) {
  const key = normalizeSearch(text);
  if (key.length < 2 || key.length > LONGEST) return null;
  const exact = findByName(key);
  if (exact) return exact;
  const raw = String(text);
  // A whole name only, never a part of one, and no other country's.
  if (COUNTRY_AFTER.test(raw))
    return findByName(normalizeSearch(raw.replace(COUNTRY_AFTER, ''))) ?? null;
  if (key.length < 3) return null;
  const rows = searchIndex();
  if (rows.some((row) => row.exact.has(key))) return null; // several share it
  const sound = soundKey(text);
  const alike =
    sound.length > 2 ? rows.filter((row) => row.sounds.includes(sound)) : [];
  if (alike.length) return only(alike);
  if (key.length < 4) return null;
  const starting = rows.filter((row) =>
    row.starts.some((name) => name.startsWith(key)),
  );
  if (starting.length) return only(starting);
  if (sound.length < 4) return null;
  return only(
    rows.filter((row) => row.sounds.some((name) => name.startsWith(sound))),
  );
}

/** Longer than any name: not a place, and not worth comparing. */
const LONGEST = 60;

/** Whether two words differ by at most one letter added, dropped or changed. */
function oneLetterApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (word, from) => word.slice(from);
  return (
    rest(a, i + 1) === rest(b, i + 1) ||
    rest(a, i + 1) === rest(b, i) ||
    rest(a, i) === rest(b, i + 1)
  );
}

/**
 * Places to offer while someone types, best first: the exact name, then names
 * that start with the text, then names with a word that does. When nothing
 * fits, names one letter away ("Bnai Brak"): offered, never gone to.
 * @param {string} text
 * @param {number} [limit]
 */
export function suggestPlaces(text, limit = 8) {
  const key = normalizeSearch(text);
  if (key.length < 2 || key.length > LONGEST) return [];
  const sound = soundKey(text);
  const starts = (names, start) =>
    start.length > 0 && names.some((name) => name.startsWith(start));
  const score = (row) => {
    if (row.exact.has(key)) return 0;
    if (starts(row.starts, key)) return 1;
    if (starts(row.sounds, sound)) return 2;
    return starts(row.words, sound) ? 3 : null;
  };
  const hits = searchIndex()
    .map((row) => ({ row, score: score(row) }))
    .filter((hit) => hit.score !== null)
    .sort((a, b) => a.score - b.score || a.row.rank - b.row.rank)
    .map((hit) => hit.row);
  const close =
    hits.length || key.length < 6
      ? hits
      : searchIndex().filter((row) =>
          [...row.starts, ...row.sounds].some(
            (name) =>
              oneLetterApart(name, key) ||
              (sound.length > 4 && oneLetterApart(name, sound)),
          ),
        );
  return close.slice(0, limit).map((row) => row.place);
}

/** The nearest bigger town, to tell two places of one name apart. */
export function nearestTown(place) {
  const squash = Math.cos((place.lat * Math.PI) / 180);
  const far = (p) =>
    Math.hypot(p.lat - place.lat, (p.lon - place.lon) * squash);
  return ALL_PLACES.filter(
    (p) => p !== place && !(p.kind > 1) && p.name !== place.name,
  ).reduce((best, p) => (far(p) < far(best) ? p : best));
}
