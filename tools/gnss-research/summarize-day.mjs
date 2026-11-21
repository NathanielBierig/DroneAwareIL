import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync('C:/dev/data/out-2023-10-16/cells-day.json'));
const h = JSON.parse(fs.readFileSync('C:/dev/data/out-2023-10-16/cells-hourly.json'));
const il = d.israel.filter(c=>c.total>=10);
console.log('Israel cells with >=10 aircraft but <10% bad:'); console.table(il.filter(c=>c.pct<10));
console.log('pct distribution (Israel, n>=10):', [0,2,10,25,50,75].map(t=>`>=${t}%: ${il.filter(c=>c.pct>=t).length}`).join('  '));
for (const reg of ['israel','control']) {
  const by = {}; for (const [k,tot,bad] of h[reg]) { const hr = +k.split('|')[0]; (by[hr] ||= [0,0]); by[hr][0]+=tot; by[hr][1]+=bad; }
  console.log(`\n${reg} hourly bad-share (UTC), aircraft-hours:`);
  console.log(Object.keys(by).sort((a,b)=>a-b).map(hr=>`${String(hr).padStart(2)}h ${(100*by[hr][1]/by[hr][0]).toFixed(0).padStart(3)}% (${by[hr][0]})`).join('\n'));
}
