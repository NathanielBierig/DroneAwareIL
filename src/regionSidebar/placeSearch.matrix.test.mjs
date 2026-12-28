// Issue 106: what a visitor types in the sidebar's place search, and where it
// goes. The table is written out here, not read from the list, so that a town
// or a spelling that goes missing fails.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SEARCH_PLACES,
  findSearchPlace,
  normalizeSearch,
} from '../briefing/searchPlaces.js';
import { setLocale } from '../i18n/index.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from './briefAt.js';
import { bindPlaceSearch } from './placeSearch.js';

/** id: every text that must find it (English name, Hebrew name, other spellings). */
const TOWNS = {
  jerusalem: ['Jerusalem', 'ירושלים', 'Al Quds', 'al-Quds', 'Yerushalayim'],
  'tel-aviv': [
    'Tel Aviv',
    'תל אביב',
    'Tel Aviv Yafo',
    'Tel Aviv-Yafo',
    'Tel Aviv-Jaffa',
    'Jaffa',
    'Yafo',
    'יפו',
    'תל אביב יפו',
    'תל אביב-יפו',
    'תל־אביב',
    'ת"א',
    'ת״א',
  ],
  haifa: ['Haifa', 'חיפה'],
  'be-er-sheva': [
    "Be'er Sheva",
    'באר שבע',
    'באר־שבע',
    'Beersheba',
    'Beer Sheba',
    'Beer Sheva',
    "Be'er-Sheva",
  ],
  eilat: ['Eilat', 'אילת', 'Elat'],
  netanya: ['Netanya', 'נתניה', 'Natanya', 'Nathanya'],
  ashdod: ['Ashdod', 'אשדוד'],
  ashkelon: ['Ashkelon', 'אשקלון', 'Ashqelon'],
  'rishon-lezion': [
    'Rishon LeZion',
    'ראשון לציון',
    'Rishon Le Zion',
    'Rishon Le-Tsiyon',
    'Rishon',
    'ראשל"צ',
  ],
  'petah-tikva': [
    'Petah Tikva',
    'פתח תקווה',
    'פתח תקוה',
    'פתח-תקווה',
    'Petach Tikva',
    'Petah Tiqwa',
    'Petah Tiqva',
    'Petach Tikvah',
    'Petah Tikvah',
  ],
  holon: ['Holon', 'חולון'],
  rehovot: ['Rehovot', 'רחובות', 'Rehovoth'],
  herzliya: ['Herzliya', 'הרצליה', 'הרצלייה', 'Herzlia', 'Herzliyya'],
  'kfar-saba': ['Kfar Saba', 'כפר סבא', 'Kfar Sava', 'Kefar Sava'],
  'ra-anana': ["Ra'anana", 'רעננה', 'Raanana'],
  hadera: ['Hadera', 'חדרה', 'Khadera'],
  nazareth: ['Nazareth', 'נצרת', 'Nasra', 'Natseret'],
  tiberias: ['Tiberias', 'טבריה', 'טבריא', 'Tveria', 'Tveriya', 'Teverya'],
  safed: ['Safed', 'צפת', 'Tzfat', 'Zefat', 'Tsfat', 'Zfat'],
  acre: ['Acre', 'עכו', 'Akko', 'Acco'],
  nahariya: [
    'Nahariya',
    'נהריה',
    'נהרייה',
    'Nahariyya',
    'Nahariah',
    'Nahariyah',
  ],
  karmiel: ['Karmiel', 'כרמיאל', "Karmi'el", 'Carmiel'],
  afula: ['Afula', 'עפולה', 'Afulah'],
  'kiryat-shmona': [
    'Kiryat Shmona',
    'קריית שמונה',
    'קרית שמונה',
    'קרית-שמונה',
    'Qiryat Shemona',
    'Kiryat Shemona',
    'Qiryat Shmona',
    'Kiryat Shmonah',
  ],
  'beit-she-an': [
    "Beit She'an",
    'בית שאן',
    'Beit Shean',
    'Bet Shean',
    'Beth Shean',
  ],
  dimona: ['Dimona', 'דימונה'],
  arad: ['Arad', 'ערד'],
  'mitzpe-ramon': ['Mitzpe Ramon', 'מצפה רמון', 'Mitspe Ramon', 'Mizpe Ramon'],
  sderot: ['Sderot', 'שדרות', 'Sederot'],
  'beit-shemesh': ['Beit Shemesh', 'בית שמש', 'Bet Shemesh', 'Beth Shemesh'],
  'modi-in': [
    "Modi'in",
    'מודיעין',
    'Modiin',
    'Modiin Maccabim Reut',
    "Modi'in-Maccabim-Re'ut",
    'מודיעין מכבים רעות',
    'מודיעין-מכבים-רעות',
  ],
  ramallah: ['Ramallah', 'רמאללה', 'רמאלה', 'רמללה'],
  nablus: ['Nablus', 'שכם', 'Shechem', 'Nabulus', 'נבלוס'],
  hebron: ['Hebron', 'חברון', 'Al Khalil', 'al-Khalil'],
  jericho: ['Jericho', 'יריחו', 'Ariha'],
  jenin: [
    'Jenin',
    'ג׳נין',
    "ג'נין",
    'ג’נין',
    'ג`נין',
    'ג´נין',
    'גʼנין',
    'גנין',
  ],
  tulkarm: ['Tulkarm', 'טולכרם', 'טול כרם', 'Tulkarem'],
  qalqilya: ['Qalqilya', 'קלקיליה', 'Qalqiliya', 'Qalqilyah'],
  'gaza-city': ['Gaza City', 'העיר עזה', 'Gaza', 'עזה', 'עיר עזה'],
  'deir-al-balah': [
    'Deir al-Balah',
    'דיר אל-בלח',
    'דיר אל בלח',
    'דיר אלבלח',
    'Deir el Balah',
    'Deir al Balah',
  ],
};

const id = (text) => findSearchPlace(text)?.id ?? null;

test('the table covers exactly the towns in the list', () => {
  assert.deepEqual(
    Object.keys(TOWNS).sort(),
    SEARCH_PLACES.map((place) => place.id).sort(),
  );
});

test('every town is found by each of its spellings, in any case and spacing', () => {
  const missed = [];
  for (const [town, texts] of Object.entries(TOWNS))
    for (const text of texts)
      for (const variant of [
        text,
        text.toUpperCase(),
        text.toLowerCase(),
        `  ${text}  `,
        text.replace(/ /g, '-'),
        text.replace(/ /g, ''),
        text.replace(/ /g, '   '),
      ])
        if (id(variant) !== town)
          missed.push(`${JSON.stringify(variant)} -> ${id(variant)}`);
  assert.deepEqual(missed, []);
});

test('no spelling in the list belongs to two towns', () => {
  const owner = new Map();
  for (const place of SEARCH_PLACES)
    for (const name of [
      place.name,
      place.he,
      ...(place.aka ?? []),
      ...(place.also ?? []),
    ]) {
      const key = normalizeSearch(name);
      assert.equal(owner.get(key) ?? place.id, place.id, name);
      owner.set(key, place.id);
    }
});

test('a town followed by "Israel" or "ישראל" is that town', () => {
  for (const [town, texts] of Object.entries(TOWNS))
    assert.equal(id(`${texts[0]}, Israel`), town, texts[0]);
  assert.equal(id('Haifa Israel'), 'haifa');
  assert.equal(id('haifa,israel'), 'haifa');
  assert.equal(id('חיפה ישראל'), 'haifa');
  assert.equal(id('חיפה, ישראל'), 'haifa');
});

const ELSEWHERE = [
  'London',
  'Paris',
  'New York',
  'Berlin',
  'Rome',
  'Beirut',
  'Amman',
  'Damascus',
  'Cairo',
  'Istanbul',
  'Athens',
  'Nicosia',
  'Larnaca',
  'Dubai',
  'Tokyo',
  'Moscow',
  'Aqaba',
  'Sidon',
  'לונדון',
  'פריז',
  'ביירות',
  'עמאן',
  'דמשק',
  'קהיר',
  'ניו יורק',
  // Same name abroad.
  'Hebron, Kentucky',
  'Nazareth, USA',
  'Nazareth, Pennsylvania',
  'Jericho, New York',
  'Jerusalem, Arkansas',
  'Acre, Brazil',
  'Arad, Romania',
  'Hebron KY Israel',
  'Haifa Street, Baghdad',
  'Hebron, Kentucky, Israel',
  // In Israel or the West Bank and not in the list.
  'Ramat Gan',
  'Ramla',
  'Lod',
  'Bnei Brak',
  'Bat Yam',
  'Kiryat Gat',
  'Umm al-Fahm',
  'Bethlehem',
  'Modiin Illit',
  'בני ברק',
  'בית לחם',
  'קריית גת',
  'Lod Israel',
  'London Israel',
];

test('a place that is not in the list finds nothing', () => {
  const found = ELSEWHERE.filter((text) => id(text) !== null);
  assert.deepEqual(found, []);
});

test('partial names: one town or none, never a pick between two', () => {
  for (const [text, town] of [
    ['jerus', 'jerusalem'],
    ['ירוש', 'jerusalem'],
    ['ramal', 'ramallah'],
    ['tel', 'tel-aviv'],
    ['נה', 'nahariya'],
  ])
    assert.equal(id(text), town, text);
  for (const text of ['ra', 'ha', 'ash', 'be', 'bet', 'beit', 'בית', 'ni'])
    assert.equal(id(text), null, text);
  // The Israel suffix needs a whole town name before it.
  for (const text of ['jerus Israel', 'tel Israel', 'Israel', 'ישראל'])
    assert.equal(id(text), null, text);
});

// Starts of spellings added for issue 106: they count only when typed in full.
test('an unfinished word does not move the map', () => {
  for (const text of [
    'עי',
    'עיר',
    'עז',
    'ke',
    'kef',
    'ca',
    'car',
    'se',
    'sed',
    'kh',
    'kha',
    'zf',
  ])
    assert.equal(id(text), null, text);
});

const JUNK = [
  '',
  ' ',
  'x',
  'ה',
  "'",
  '---',
  '🚁',
  '🚁🚁🚁',
  'a'.repeat(5000),
  'haifa'.repeat(1000),
  '<b>Haifa</b>',
  '<img src=x onerror=alert(1)>',
  '"><script>alert(1)</script>',
  '32.0853, 34.7818',
  '32.0853',
  '31°46′N 35°13′E',
  '.*',
  '__proto__',
  'constructor',
];

test('empty, one letter, very long, symbol, HTML-like and coordinate text find nothing', () => {
  for (const text of JUNK) assert.equal(id(text), null, text.slice(0, 40));
});

function setup() {
  const win = new EventTarget();
  const seen = [];
  win.addEventListener(GO_TO_EVENT, (e) => seen.push(['go', e.detail.name]));
  win.addEventListener(BRIEF_AT_EVENT, () => seen.push(['brief']));
  const input = Object.assign(new EventTarget(), { value: '' });
  const list = { replaceChildren() {} };
  const note = { hidden: true, textContent: '' };
  const doc = { createElement: () => ({ value: '' }) };
  bindPlaceSearch({ win, doc, input, list, note });
  const type = (value) => {
    input.value = value;
    input.dispatchEvent(
      Object.assign(new Event('input'), { inputType: 'insertText' }),
    );
  };
  const enter = () =>
    input.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
  return { seen, input, note, type, enter };
}

test('a place not in the list moves nothing, by Enter or by leaving the box, after a good search too', () => {
  const { seen, input, note, type, enter } = setup();
  type('Haifa');
  enter();
  seen.length = 0;
  for (const text of [...ELSEWHERE, ...JUNK.filter((s) => s.trim())]) {
    type(text);
    enter();
    input.dispatchEvent(new Event('change'));
    assert.equal(note.hidden, false, text.slice(0, 40));
  }
  assert.deepEqual(seen, []);
});

test('two searches in a row: both asked, in order, so the last one wins', () => {
  const { seen, type, enter } = setup();
  type('Haifa');
  enter();
  type('Eilat');
  enter();
  assert.deepEqual(seen, [
    ['go', 'Haifa'],
    ['brief'],
    ['go', 'Eilat'],
    ['brief'],
  ]);
});

test('a long text is cut in the note, HTML-like text stays text', () => {
  const { note, type, enter } = setup();
  type('a'.repeat(5000));
  enter();
  assert.ok(note.textContent.length < 200, `${note.textContent.length}`);
  assert.match(note.textContent, /…/);
  type('<b>Haifa</b>');
  enter();
  assert.match(note.textContent, /<b>Haifa<\/b>/);
});

test('cutting a long name never splits an emoji', () => {
  const { note, type, enter } = setup();
  type('🚁'.repeat(100));
  enter();
  assert.ok(note.textContent.isWellFormed());
});

test('a language switch words the note and the found name again', (context) => {
  context.after(() => setLocale('en'));
  const { seen, input, note, type, enter } = setup();
  type('Atlantis');
  enter();
  setLocale('he');
  assert.match(note.textContent, /אין ברשימה מקום בשם/);
  assert.match(note.textContent, /Atlantis/);
  setLocale('en');
  assert.match(note.textContent, /No place called "Atlantis"/);
  type('Haifa');
  enter();
  seen.length = 0;
  setLocale('he');
  assert.equal(input.value, 'חיפה');
  assert.equal(note.hidden, true);
  setLocale('en');
  assert.equal(input.value, 'Haifa');
  // Typed and not yet searched: left alone.
  type('Eil');
  setLocale('he');
  assert.equal(input.value, 'Eil');
  assert.deepEqual(seen, [], 'a language switch is not a search');
});
