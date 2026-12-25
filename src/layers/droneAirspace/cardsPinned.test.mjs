import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDroneAirspaceCard } from './cards.js';

const row = {
  stableId: 'x',
  name: 'Zone',
  type: 'Zone',
  agency: 'AIP Israel ENR 5.1, AIRAC AMDT 002/2026, effective 2026-11-26',
};

test('an official zone keeps its AIP line when folded; a community zone has none', () => {
  assert.equal(
    buildDroneAirspaceCard({ ...row, typeCode: 'C' }).pinned,
    'AIP snapshot, AMDT 002/2026. Consult NOTAM.',
  );
  assert.equal(
    'pinned' in buildDroneAirspaceCard({ ...row, typeCode: 'U' }),
    false,
  );
});
