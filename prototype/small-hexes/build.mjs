// Throwaway prototype (issue #39): writes index.html with two recorded days.
// Run from the repo root: node prototype/small-hexes/build.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync } from 'node:fs';
import { cellToBoundary, cellToLatLng, greatCircleDistance, latLngToCell, polygonToCells } from 'h3-js';
import { gnssIntegrityLevel } from '../../src/layers/gnss/records.js';
import { inRegion } from '../../src/config/region.js';

const KM = 22;
const MIN = 5;
const DAYS = ['2025-06-18', '2026-11-20'];
const box = { south: 29.5, north: 33.3, west: 34.2, east: 35.7 };
const ring = [[box.south, box.west], [box.south, box.east], [box.north, box.east], [box.north, box.west]];
const db = new DatabaseSync('C:/dev/data/gnss-store.sqlite', { readOnly: true });
const query = db.prepare(
  `SELECT icao, t, lat, lon, degraded FROM obs WHERE day = ? AND region = 'israel'
    AND type = 'adsb_icao' AND (version IS NULL OR version IN (1,2))`,
);
const round = (ll) => ll.map((v) => +v.toFixed(3));
const outline = (id) => cellToBoundary(id).map(round);

const days = DAYS.map((day) => {
  const latest = new Map();
  for (const r of query.all(day)) {
    const tick = Math.ceil(r.t / 120);
    if (tick * 120 - r.t < 60 && inRegion(r.lat, r.lon)) latest.set(`${r.icao}|${tick}`, r);
  }
  const rows = [...latest.values()];

  // Left: today's hexes, one tally per hex per hour; purple if any hour is flagged.
  const big = new Map();
  for (const r of rows) {
    const id = latLngToCell(r.lat, r.lon, 4);
    const hours = big.get(id) ?? big.set(id, new Map()).get(id);
    const h = Math.floor(r.t / 3600);
    const t = hours.get(h) ?? hours.set(h, { seen: new Set(), bad: new Set() }).get(h);
    t.seen.add(r.icao);
    if (r.degraded) t.bad.add(r.icao);
  }
  const left = polygonToCells(ring, 4).flatMap((id) => {
    const hours = [...(big.get(id)?.values() ?? [])];
    const n = hours.reduce((s, t) => s + t.seen.size, 0);
    const purple = hours.some((t) => gnssIntegrityLevel(t.seen.size, t.bad.size).level !== 'low');
    return n >= MIN || purple ? [{ p: outline(id), n, purple }] : [];
  });

  // Right: share of plane-hours within KM of the small hex's centre.
  const right = polygonToCells(ring, 5).flatMap((id) => {
    const centre = cellToLatLng(id);
    const seen = new Map(); // "icao|hour" -> degraded
    for (const r of rows) {
      if (Math.abs(r.lat - centre[0]) > 0.3 || greatCircleDistance(centre, [r.lat, r.lon], 'km') > KM) continue;
      const k = `${r.icao}|${Math.floor(r.t / 3600)}`;
      seen.set(k, seen.get(k) || r.degraded);
    }
    const n = seen.size;
    if (n < MIN) return [];
    const bad = [...seen.values()].filter(Boolean).length;
    // Same discount as the app: one degraded aircraft never counts.
    return [{ p: outline(id), n, s: +gnssIntegrityLevel(n, bad).percent.toFixed(1) }];
  });
  console.log(day, 'left', left.length, 'right', right.length);
  return { day, left, right };
});

// Natural Earth land (public domain), for orientation only.
const land = JSON.parse(readFileSync('C:/dev/data/natural-earth/ne_10m_land.geojson', 'utf8'));
const coast = [];
for (const f of land.features) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys)
    for (const r of poly) {
      const near = r.filter(([x, y]) => x > 32 && x < 38 && y > 28 && y < 35);
      if (near.length > 1) coast.push(near.map(([x, y]) => round([y, x])));
    }
}
const cities = [['Haifa', 32.81, 34.99], ['Tel Aviv', 32.08, 34.78], ['Jerusalem', 31.77, 35.21], ['Beersheba', 31.25, 34.79], ['Eilat', 29.56, 34.95]];

const html = `<!doctype html>
<meta charset="utf-8">
<title>Small hexes prototype</title>
<style>
  body{margin:0;background:#0b0f17;color:#e5e7eb;font:13px system-ui,sans-serif;padding:12px}
  h1{font-size:15px;margin:0 0 6px} h2{font-size:13px;margin:0 0 4px}
  .maps{display:flex;gap:16px} svg{background:#111827;border-radius:6px;height:calc(100vh - 165px)}
  .key{display:flex;gap:18px;flex-wrap:wrap;margin:6px 0}
  .key i{display:inline-block;width:14px;height:14px;vertical-align:-3px;margin-right:5px;border-radius:3px}
  select{background:#111827;color:#e5e7eb;border:1px solid #374151}
</style>
<h1>Recorded day, not live: <select id="day"></select> Prototype, awareness only.</h1>
<div class="key">
  <span><i style="background:#6d28d9"></i>Left: flagged in at least one hour</span>
  <span><i style="background:linear-gradient(90deg,#8b5cf622,#6d28d9)"></i>Right: share of planes within ${KM} km with low accuracy, faint 2% to solid 20%+</span>
  <span><i style="border:1px solid #94a3b8;width:12px;height:12px"></i>Seen, under 2%</span>
  <span><i style="background:#111827;border:1px dashed #6b7280;width:12px;height:12px"></i>Empty: not enough aircraft (under ${MIN}), not clear</span>
</div>
<div class="maps">
  <div><h2>Today: big hexes (about 45 km)</h2><svg id="left"></svg></div>
  <div><h2>Proposal: small hexes, ${KM} km share</h2><svg id="right"></svg></div>
</div>
<script>
const DATA=${JSON.stringify({ box, days, coast, cities })};
const {box,coast,cities}=DATA, K=Math.cos(31.4*Math.PI/180);
const W=(box.east-box.west)*K*100, H=(box.north-box.south)*100;
const pts=p=>p.map(([la,lo])=>((lo-box.west)*K*100).toFixed(1)+','+((box.north-la)*100).toFixed(1)).join(' ');
function fill(side,c){
  if(side==='left') return c.purple?'fill="#6d28d9" fill-opacity=".75" stroke="#a78bfa"':'fill="none" stroke="#94a3b8" stroke-opacity=".8"';
  if(c.s<2) return 'fill="none" stroke="#94a3b8" stroke-opacity=".45"';
  return 'fill="#6d28d9" stroke="none" fill-opacity="'+(0.25+0.65*Math.min(1,(c.s-2)/18)).toFixed(2)+'"';
}
function draw(day){
  for(const side of ['left','right']){
    const svg=document.getElementById(side);
    svg.setAttribute('viewBox','0 0 '+W+' '+H);
    svg.innerHTML=coast.map(c=>'<polyline points="'+pts(c)+'" fill="none" stroke="#475569" stroke-width="1"/>').join('')
      +day[side].map(c=>'<polygon points="'+pts(c.p)+'" '+fill(side,c)+' stroke-width=".8"><title>'+c.n+' plane-hours'+(side==='right'?', '+c.s+'%':'')+'</title></polygon>').join('')
      +cities.map(([n,la,lo])=>{const [x,y]=pts([[la,lo]]).split(',');return '<circle cx="'+x+'" cy="'+y+'" r="1.8" fill="#fff"/><text x="'+(+x+4)+'" y="'+(+y+3)+'" font-size="8" fill="#fff" stroke="#000" stroke-width="2" paint-order="stroke">'+n+'</text>'}).join('');
  }
}
const sel=document.getElementById('day');
sel.innerHTML=DATA.days.map((d,i)=>'<option value="'+i+'">'+d.day+'</option>').join('');
sel.onchange=()=>draw(DATA.days[sel.value]);
draw(DATA.days[0]);
</script>
`;
writeFileSync('prototype/small-hexes/index.html', html);
console.log((html.length / 1024).toFixed(0), 'KB');
