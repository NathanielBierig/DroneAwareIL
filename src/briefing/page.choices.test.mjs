// Issue 113: the verdict on screen always matches the choices on screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { Window } from 'happy-dom';

const win = new Window();
win.document.write(
  readFileSync(new URL('../../briefing.html', import.meta.url), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<link[^>]*>/g, ''),
);
const before = {
  window: globalThis.window,
  document: globalThis.document,
  CustomEvent: globalThis.CustomEvent,
  FormData: globalThis.FormData,
  fetch: globalThis.fetch,
};
let fetches = 0;
Object.assign(globalThis, {
  window: win,
  document: win.document,
  CustomEvent: win.CustomEvent,
  FormData: win.FormData,
  fetch: async () => {
    fetches += 1;
    return { ok: false, status: 502, json: async () => ({}) };
  },
});
// happy-dom gives requestSubmit() a submitter; a browser gives none, and that
// is how the page tells its own briefs from a person pressing Brief.
const form = win.document.getElementById('controls');
form.requestSubmit = () =>
  form.dispatchEvent(
    new win.Event('submit', { bubbles: true, cancelable: true }),
  );
const moves = [];
win.addEventListener('region:go-to', (e) => moves.push(e.detail));
const { REBRIEF_DELAY_MS } = await import('./page.js');
after(() => Object.assign(globalThis, before));

const $ = (id) => win.document.getElementById(id);
const settle = (ms = 100) => new Promise((done) => setTimeout(done, ms));
const fire = (el, type) =>
  el.dispatchEvent(new win.Event(type, { bubbles: true }));
const pick = (id) => {
  const radio = win.document.querySelector(`input[value="${id}"]`);
  radio.checked = true;
  fire(radio, 'input');
  fire($('aircraft'), 'change');
};
const dimmed = () => $('result').getAttribute('aria-busy') === 'true';

test('several quick changes dim the old verdict and make one new brief, without moving the map', async () => {
  await settle();
  assert.match($('result').innerHTML, /Aircraft: Small quad/);
  fetches = 0;
  pick('fpv');
  pick('large-uav');
  assert.ok(dimmed(), 'the old verdict is marked at once');
  assert.equal(fetches, 0);
  await settle(REBRIEF_DELAY_MS + 200);
  assert.equal(fetches, 6, 'one brief');
  assert.match($('result').innerHTML, /Planned altitude 1000 m/);
  assert.match($('result').innerHTML, /Aircraft: Large UAV/);
  assert.ok(!dimmed());
  assert.deepEqual(moves, []);
});

test('altitude alone briefs again', async () => {
  $('altitude').value = '3000';
  fire($('altitude'), 'change');
  await settle(REBRIEF_DELAY_MS + 200);
  assert.match($('result').innerHTML, /Planned altitude 3000 m/);
});

test('coordinates not filled in yet leave no verdict for another spot', async () => {
  $('place').value = 'custom';
  fire($('place'), 'change');
  await settle(REBRIEF_DELAY_MS + 200);
  assert.equal($('result').innerHTML, '');
  assert.equal($('status').textContent, '');
  $('lat').value = '31.6';
  $('lon').value = '34.9';
  fire($('lon'), 'input');
  await settle(REBRIEF_DELAY_MS + 200);
  assert.match($('result').innerHTML, /31\.60 N/);
});
