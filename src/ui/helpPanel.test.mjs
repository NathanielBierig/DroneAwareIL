import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bindHelpPanel, renderHelpContent } from './helpPanel.js';

const fresh = () => {
  document.body.replaceChildren();
  document.body.className = '';
};
const text = () => document.getElementById('side-help-panel').textContent;

test('the "?" button is on the page from the start and opens and closes the panel', () => {
  fresh();
  const stop = bindHelpPanel();
  const button = document.getElementById('side-help-button');
  const panel = document.getElementById('side-help-panel');
  assert.ok(button);
  assert.equal(panel.hidden, true);
  assert.equal(button.getAttribute('aria-label'), 'Help and map key');

  button.click();
  assert.equal(panel.hidden, false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.ok(document.body.classList.contains('help-open'));

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(panel.hidden, true);
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.ok(!document.body.classList.contains('help-open'));

  button.click();
  panel.querySelector('.help-close').click();
  assert.equal(panel.hidden, true);

  stop();
  assert.equal(document.getElementById('side-help-button'), null);
  assert.equal(document.getElementById('side-help-panel'), null);
});

test('the help covers briefing, verdicts, zones, the six hex looks, no data and replay', () => {
  fresh();
  const stop = bindHelpPanel();
  document.getElementById('side-help-button').click();
  const all = text();
  for (const part of [
    'Click anywhere on the map, or search a place',
    'GO',
    'CAUTION',
    'NO-GO',
    'NO DATA',
    'Official restriction (AIP Israel, CAA)',
    'Unconfirmed zone',
    'Grey area: we hold no zone data there',
    'Last 3 h: high, low-accuracy share over 20%',
    'Last 3 h: medium, low-accuracy share 10–20%',
    'Last 3 h: low, low-accuracy share up to 10%',
    'Indicators earlier in 24 h',
    'Aircraft seen, no indicators in 24 h',
    'Not the same as clear',
    'What "no data" means',
    'Replay a recorded day',
  ])
    assert.ok(all.includes(part), `help says: ${part}`);
  // Six hex looks (the map key's), three zone colours.
  const keys = document.querySelectorAll('.help-key');
  assert.equal(keys.length, 2);
  assert.equal(keys[0].children.length, 3);
  assert.equal(keys[1].children.length, 6);
  stop();
});

test('the disclaimer is first and says all three things', () => {
  const body = renderHelpContent(document);
  const note = body.firstElementChild;
  assert.ok(note.classList.contains('help-disclaimer'));
  assert.match(note.textContent, /Awareness only, not for flight decisions\./);
  assert.match(note.textContent, /An empty sky is not a clear sky\./);
  assert.match(note.textContent, /Military aircraft are not shown\./);
});

test('it links to the page on how we tested the GNSS warning', () => {
  const link = renderHelpContent(document).querySelector('a.help-link');
  assert.equal(link.getAttribute('href'), '/results.html');
  assert.equal(link.textContent, 'How we tested the GNSS warning');
});

test('no missing data is ever worded as clear', () => {
  const all = renderHelpContent(document).textContent;
  assert.doesNotMatch(all, /no data (is|means) clear/i);
  assert.match(all, /No data is not the same as clear\./);
});

test('opening the help closes an open layers panel, and the layers button closes the help', () => {
  fresh();
  const rail = document.createElement('div');
  rail.className = 'gev-panel-rail--left';
  const layersButton = document.createElement('button');
  layersButton.dataset.railItem = 'data-panel';
  rail.append(layersButton);
  const layers = document.createElement('div');
  layers.id = 'data-panel';
  layers.className = 'active';
  layersButton.addEventListener('click', () => layers.classList.toggle('collapsed'));
  document.body.append(rail, layers);

  const stop = bindHelpPanel();
  const panel = document.getElementById('side-help-panel');
  document.getElementById('side-help-button').click();
  assert.equal(panel.hidden, false);
  assert.ok(layers.classList.contains('collapsed'), 'layers panel closed');

  layersButton.click();
  assert.equal(panel.hidden, true, 'help closed by the layers button');
  assert.ok(!layers.classList.contains('collapsed'), 'layers panel open again');
  stop();
});

test('on a phone the help leaves the layers panel alone', () => {
  fresh();
  document.body.classList.add('mobile-shell');
  const rail = document.createElement('div');
  rail.className = 'gev-panel-rail--left';
  const layersButton = document.createElement('button');
  layersButton.dataset.railItem = 'data-panel';
  rail.append(layersButton);
  const layers = document.createElement('div');
  layers.id = 'data-panel';
  layers.className = 'active';
  layersButton.addEventListener('click', () => layers.classList.toggle('collapsed'));
  document.body.append(rail, layers);
  const stop = bindHelpPanel();
  document.getElementById('side-help-button').click();
  assert.ok(!layers.classList.contains('collapsed'));
  stop();
});

test('the map page loads the help', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.match(html, /<script type="module" src="\/src\/ui\/helpBoot\.js"><\/script>/);
});

test('the help key matches the map key for thin and empty hexes', () => {
  // UX review 2026-12-13: help said "Nothing drawn" while the map and its key
  // draw faint outlines for those hexes.
  fresh();
  bindHelpPanel();
  document.getElementById('side-help-button').click();
  assert.match(text(), /Empty: not enough aircraft\. Not the same as clear\./);
  assert.doesNotMatch(text(), /Nothing drawn/);
});

test('the help names the AIP edition behind the official zones, with the official link', () => {
  const body = renderHelpContent(document);
  const line = body.querySelector('.help-aip-edition');
  assert.ok(line, 'edition line');
  assert.match(line.textContent, /AIRAC AMDT 002\/2026/);
  assert.match(line.textContent, /2026-11-26/);
  assert.equal(line.querySelector('a').getAttribute('href'), 'https://www.gov.il/en/pages/electronic-aip');
});
