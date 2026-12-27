/**
 * Places the sidebar search knows: 40 civil cities and towns across Israel, the
 * West Bank and Gaza (owner decision 2026-11-29: more than the 7 quick choices,
 * not too many). Coordinates are the OpenStreetMap place nodes (ODbL, credit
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

/**
 * Lower case, letters and digits only: "Be'er Sheva", "beer-sheva" and
 * "BEERSHEVA" all match. The modifier letters some keyboards type for an
 * apostrophe or a geresh count as punctuation too.
 */
export const normalizeSearch = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]|[\u02b9\u02bb\u02bc]/gu, '');

/** "Haifa, Israel" or "חיפה ישראל": the country after a town's whole name. */
const COUNTRY_AFTER = /[\s,]+(?:israel|ישראל)[\s.]*$/iu;

const findByName = (key) =>
  SEARCH_PLACES.find(
    (place) =>
      normalizeSearch(place.name) === key ||
      normalizeSearch(place.he) === key ||
      place.id.replace(/-/g, '') === key ||
      [...(place.aka ?? []), ...(place.also ?? [])].some(
        (other) => normalizeSearch(other) === key,
      ),
  );

/**
 * The place a typed or picked text means, or null. An exact name or other
 * spelling wins, with or without "Israel" after it; otherwise a prefix that fits exactly one place. Never guesses
 * between several.
 * @param {string} text
 * @returns {{id: string, name: string, lat: number, lon: number}|null}
 */
export function findSearchPlace(text) {
  const key = normalizeSearch(text);
  if (key.length < 2) return null;
  const exact = findByName(key);
  if (exact) return exact;
  const raw = String(text);
  // A whole name only, never a part of one, and no other country's.
  if (COUNTRY_AFTER.test(raw))
    return findByName(normalizeSearch(raw.replace(COUNTRY_AFTER, ''))) ?? null;
  const starts = SEARCH_PLACES.filter((place) =>
    [place.name, place.he, ...(place.aka ?? [])].some(
      (name) => name && normalizeSearch(name).startsWith(key),
    ),
  );
  return starts.length === 1 ? starts[0] : null;
}
