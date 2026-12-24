/**
 * Write src/data/geoidRegion.json: the EGM96 grid nodes around the map's
 * region, so the app needs the 1.85 MB world grid only outside it. Run again if
 * REGION_BBOX grows; src/data/geoid.test.mjs fails when the patch is too small.
 *
 *   node scripts/build-geoid-region.mjs
 */
import { writeFile } from 'node:fs/promises';
import { meanSeaLevel } from 'egm96-universal';
import { REGION_BBOX } from '../src/config/region.js';

/** Grid nodes per degree: EGM96 is a 15 arc-minute grid. */
const PER_DEGREE = 4;
const MARGIN_DEG = 1;

const south = Math.floor(REGION_BBOX.south - MARGIN_DEG);
const north = Math.ceil(REGION_BBOX.north + MARGIN_DEG);
const west = Math.floor(REGION_BBOX.west - MARGIN_DEG);
const east = Math.ceil(REGION_BBOX.east + MARGIN_DEG);
const columns = (east - west) * PER_DEGREE + 1;
const rows = (north - south) * PER_DEGREE + 1;

const centimetres = [];
for (let row = 0; row < rows; row++)
  for (let column = 0; column < columns; column++)
    centimetres.push(
      Math.round(
        meanSeaLevel(south + row / PER_DEGREE, west + column / PER_DEGREE) *
          100,
      ),
    );

const patch = {
  model: 'EGM96',
  south,
  west,
  rows,
  columns,
  perDegree: PER_DEGREE,
  centimetres,
};
await writeFile(
  new URL('../src/data/geoidRegion.json', import.meta.url),
  `${JSON.stringify(patch)}\n`,
);
console.log(`geoidRegion.json: ${rows} x ${columns} nodes`);
