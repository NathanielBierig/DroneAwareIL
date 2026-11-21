import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { latLngToCell, cellToLatLng } = require('h3-js');
const root = process.argv[2], outDir = process.argv[3];
const REGIONS = {
  israel:  { s: 29,  n: 35.5, w: 32, e: 37.5 },
  control: { s: 46,  n: 50,   w: 7,  e: 15 },   // Alps / southern Germany / Austria
};
const regionOf = (lat, lon) => { for (const [k,r] of Object.entries(REGIONS)) if (lat>=r.s&&lat<=r.n&&lon>=r.w&&lon<=r.e) return k; return null; };
const bad = (nic, nacp) => (nacp != null && nacp < 8) || (nic != null && nic < 7 && !(nic === 0 && nacp != null && nacp >= 10));
const stats = { files:0, pts:0, ptsInRegion:{}, withDetail:{}, withNic:{}, withNacp:{}, types:{}, versions:{} };
const cells = {}; // region -> cell -> Map(icao -> {bad:boolean, n})
const hourly = {}; // region -> `${hour}|${cell}` -> {tot:Set, bad:Set}
for (const d of fs.readdirSync(root)) for (const f of fs.readdirSync(path.join(root,d))) {
  stats.files++;
  const buf = fs.readFileSync(path.join(root,d,f));
  let j; try { j = JSON.parse(zlib.gunzipSync(buf).toString()); } catch { try { j = JSON.parse(buf.toString()); } catch { continue; } }
  const icao = j.icao, base = j.timestamp;
  for (const p of j.trace || []) {
    stats.pts++;
    const lat = p[1], lon = p[2]; const reg = regionOf(lat, lon); if (!reg) continue;
    stats.ptsInRegion[reg] = (stats.ptsInRegion[reg]||0)+1;
    const det = p[8]; if (!det || typeof det !== 'object') continue;
    stats.withDetail[reg] = (stats.withDetail[reg]||0)+1;
    const type = p[9] || det.type; stats.types[type] = (stats.types[type]||0)+1;
    if (det.version != null) stats.versions[det.version] = (stats.versions[det.version]||0)+1;
    const hasNic = det.nic != null, hasNacp = det.nac_p != null;
    if (hasNic) stats.withNic[reg] = (stats.withNic[reg]||0)+1;
    if (hasNacp) stats.withNacp[reg] = (stats.withNacp[reg]||0)+1;
    if (!(type === 'adsb_icao')) continue;
    if (det.version != null && det.version !== 1 && det.version !== 2) continue;
    if (!hasNic && !hasNacp) continue;
    const cell = latLngToCell(lat, lon, 4);
    const hour = Math.floor((base + p[0]) / 3600) % 24;
    const isBad = bad(det.nic, det.nac_p);
    for (const key of [`all|${cell}`, `${hour}|${cell}`]) {
      const h = (hourly[reg] ||= {}); const e = (h[key] ||= { tot:new Set(), bad:new Set() });
      e.tot.add(icao); if (isBad) e.bad.add(icao);
    }
  }
}
const out = {};
for (const [reg, h] of Object.entries(hourly)) {
  out[reg] = Object.entries(h).filter(([k])=>k.startsWith('all|')).map(([k,e]) => {
    const cell = k.slice(4); const [lat,lon] = cellToLatLng(cell);
    const total = e.tot.size, badN = e.bad.size;
    return { cell, lat:+lat.toFixed(2), lon:+lon.toFixed(2), total, bad:badN, pct:+(100*Math.max(0,badN-1)/total).toFixed(1) };
  }).sort((a,b)=>b.pct-a.pct);
}
fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(path.join(outDir,'cells-day.json'), JSON.stringify(out));
fs.writeFileSync(path.join(outDir,'stats.json'), JSON.stringify(stats,null,1));
const serial = {}; for (const [reg,h] of Object.entries(hourly)) serial[reg] = Object.entries(h).filter(([k])=>!k.startsWith('all|')).map(([k,e])=>[k,e.tot.size,e.bad.size]);
fs.writeFileSync(path.join(outDir,'cells-hourly.json'), JSON.stringify(serial));
console.log(JSON.stringify(stats,null,1));
for (const reg of Object.keys(out)) {
  const big = out[reg].filter(c=>c.total>=10);
  console.log(`\n== ${reg}: cells=${out[reg].length}, cells>=10 aircraft=${big.length}, >=10% bad: ${big.filter(c=>c.pct>=10).length}, >=2%: ${big.filter(c=>c.pct>=2).length}`);
  console.table(big.slice(0,12));
}
