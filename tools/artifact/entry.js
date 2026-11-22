// Browser entry for the standalone preview page. It runs the project's real
// briefing code (engine, adapters, renderer) on a frozen snapshot of the feeds,
// so nothing here calls a server. Bundled by build-artifact.mjs.
import { assessBriefing } from '../../src/briefing/engine.js';
import { gnssAround, nearestMetar, outlookAround } from '../../src/briefing/inputs.js';
import { renderBriefing } from '../../src/briefing/render.js';
import { normalizeAircraftId } from '../../src/briefing/chips.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

// Equirectangular map of the region, scaled by cos(latitude) so shapes look right.
const K = Math.cos((32.25 * Math.PI) / 180);
const S = 100;
const LON0 = 32;
const LAT_N = 35.5;
const project = (lon, lat) => [(lon - LON0) * K * S, (LAT_N - lat) * S];
const unproject = (x, y) => [x / (K * S) + LON0, LAT_N - y / S];

function svgEl(name, attrs = {}, text) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

const pathOf = (rings) =>
  rings
    .map((ring) => `${ring.map(([lon, lat], i) => `${i ? 'L' : 'M'}${project(lon, lat).map((n) => n.toFixed(1)).join(' ')}`).join('')}Z`)
    .join('');

let snap;
const state = { lat: 32.0853, lon: 34.7818, name: 'Tel Aviv', altitudeM: 120, aircraft: 'small-quad' };

function drawMap() {
  const svg = $('map');
  const { west, east, south, north } = snap.region;
  const [x0, y0] = project(west, north);
  const [x1, y1] = project(east, south);
  svg.setAttribute('viewBox', `${x0 - 26} ${y0 - 12} ${x1 - x0 + 40} ${y1 - y0 + 28}`);

  svg.append(svgEl('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, class: 'sea' }));
  svg.append(svgEl('path', { d: pathOf(snap.land), class: 'land' }));
  svg.append(svgEl('path', { d: pathOf(snap.lakes), class: 'lake' }));

  // Graticule with labels, one line per degree.
  for (let lat = Math.ceil(south); lat <= north; lat += 1) {
    const [, y] = project(west, lat);
    svg.append(svgEl('line', { x1: x0, x2: x1, y1: y, y2: y, class: 'grat' }));
    svg.append(svgEl('text', { x: x0 - 4, y: y + 3, class: 'axis', 'text-anchor': 'end' }, `${lat}°N`));
  }
  for (let lon = Math.ceil(west); lon <= east; lon += 1) {
    const [x] = project(lon, south);
    svg.append(svgEl('line', { x1: x, x2: x, y1: y0, y2: y1, class: 'grat' }));
    svg.append(svgEl('text', { x, y: y1 + 11, class: 'axis', 'text-anchor': 'middle' }, `${lon}°E`));
  }
  svg.append(svgEl('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, class: 'frame' }));

  // Aircraft that report navigation accuracy (the GNSS interference input).
  for (const r of snap.gnssRows) {
    const [x, y] = project(r.lon, r.lat);
    svg.append(svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 1.9, class: r.degraded ? 'ac bad' : 'ac ok' }));
  }

  // Zones: unconfirmed (orange) and official (red).
  for (const z of snap.zones) {
    const g = svgEl('g', { class: `zone ${z.typeCode === 'C' ? 'official' : 'unconfirmed'}` });
    g.append(svgEl('title', {}, `${z.name}. ${z.source}`));
    g.append(svgEl('path', { d: pathOf(z.rings) }));
    const [cx, cy] = project(
      z.rings[0].reduce((s, p) => s + p[0], 0) / z.rings[0].length,
      z.rings[0].reduce((s, p) => s + p[1], 0) / z.rings[0].length,
    );
    g.append(svgEl('text', { x: (cx + 7).toFixed(1), y: (cy + 3).toFixed(1), class: 'zlabel' }, z.id.split(':')[1]));
    svg.append(g);
  }

  // Preset places.
  for (const p of snap.presets) {
    const [x, y] = project(p.lon, p.lat);
    const g = svgEl('g', { class: 'place' });
    g.append(svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 3 }));
    g.append(svgEl('text', { x: (x - 6).toFixed(1), y: (y + 3).toFixed(1), 'text-anchor': 'end' }, p.name));
    svg.append(g);
  }

  // The selected spot: a reticle coloured by the verdict.
  const sel = svgEl('g', { id: 'sel', class: 'sel' });
  sel.append(svgEl('circle', { r: 9 }));
  sel.append(svgEl('line', { x1: -14, x2: -4, y1: 0, y2: 0 }));
  sel.append(svgEl('line', { x1: 4, x2: 14, y1: 0, y2: 0 }));
  sel.append(svgEl('line', { y1: -14, y2: -4, x1: 0, x2: 0 }));
  sel.append(svgEl('line', { y1: 4, y2: 14, x1: 0, x2: 0 }));
  svg.append(sel);

  svg.addEventListener('click', (event) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    const [lon, lat] = unproject(pt.x, pt.y);
    if (lat < south || lat > north || lon < west || lon > east) return;
    state.lat = Number(lat.toFixed(4));
    state.lon = Number(lon.toFixed(4));
    state.name = 'Selected spot';
    update();
  });
}

function update() {
  const { lat, lon, name, altitudeM, aircraft } = state;
  // The snapshot is judged at the moment it was taken, so its reports are not "old".
  const brief = assessBriefing({
    now: snap.takenAt,
    altitudeM,
    gnss: gnssAround(snap.gnssRows, lat, lon, { ageMs: snap.gnssAgeMs }),
    weather: nearestMetar(snap.metarRows, lat, lon),
    outlook: outlookAround(snap.windRows, snap.tafRows, lat, lon),
    aircraft,
  });
  $('result').innerHTML = renderBriefing(brief, { place: name, lat, lon });
  const [x, y] = project(lon, lat);
  const sel = $('sel');
  sel.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  sel.setAttribute('data-verdict', brief.verdict);
  for (const b of document.querySelectorAll('.preset'))
    b.setAttribute('aria-pressed', String(b.dataset.id === state.presetId));
}

function drawPresets() {
  const row = $('presets');
  for (const p of snap.presets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.dataset.id = p.id;
    b.textContent = p.name;
    b.addEventListener('click', () => {
      Object.assign(state, { lat: p.lat, lon: p.lon, name: p.name, presetId: p.id });
      update();
    });
    row.append(b);
  }
}

function drawLegend() {
  const official = snap.zones.filter((z) => z.typeCode === 'C').length;
  const unconfirmed = snap.zones.length - official;
  const bad = snap.gnssRows.filter((r) => r.degraded).length;
  $('legend').innerHTML =
    `<li><span class="sw official"></span>Official restriction: ${official}. None yet, because no official source may be copied.</li>` +
    `<li><span class="sw unconfirmed"></span>Unconfirmed zone: ${unconfirmed}. A 5 km buffer around a scheduled civil airport. Not an official restriction.</li>` +
    `<li><span class="sw ok"></span>Aircraft reporting good navigation accuracy: ${snap.gnssRows.length - bad}.</li>` +
    `<li><span class="sw bad"></span>Aircraft reporting low accuracy: ${bad}. This is an interference indicator, not a cause.</li>` +
    `<li class="nodata">Nothing drawn means no zone data here. It is not the same as clear.</li>`;
}

async function start() {
  try {
    const response = await fetch('snapshot.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    snap = await response.json();
  } catch (error) {
    $('result').textContent = `The snapshot could not be loaded (${error.message}). Reload the page.`;
    return;
  }
  $('banner').textContent =
    `Frozen snapshot from ${new Date(snap.takenAt).toISOString().slice(0, 16).replace('T', ' ')} UTC. Aircraft, weather and zones were copied from the live feeds at that moment, so nothing here updates. The live app needs a server. Awareness only, not for flight decisions.`;
  drawMap();
  drawPresets();
  drawLegend();
  const read = () => {
    state.altitudeM = Number($('altitude').value);
    state.aircraft = normalizeAircraftId(new FormData($('controls')).get('aircraft'));
  };
  $('controls').addEventListener('change', () => {
    read();
    update();
  });
  $('controls').addEventListener('submit', (event) => event.preventDefault());
  read();
  state.presetId = 'tel-aviv';
  update();
}

start();
