import assert from 'node:assert/strict';
import test from 'node:test';
import { isDegraded } from './classify.mjs';

test('healthy navigation accuracy is not degraded', () => {
  assert.equal(isDegraded({ nic: 8, nacp: 9 }), false);
});

test('NIC below 7 is degraded', () => {
  assert.equal(isDegraded({ nic: 6, nacp: 9 }), true);
  assert.equal(isDegraded({ nic: 7, nacp: 9 }), false);
});

test('NACp below 8 is degraded', () => {
  assert.equal(isDegraded({ nic: 8, nacp: 7 }), true);
  assert.equal(isDegraded({ nic: 8, nacp: 8 }), false);
});

test('NIC 0 with NACp of 10 or more is the upstream exception, not degraded', () => {
  assert.equal(isDegraded({ nic: 0, nacp: 10 }), false);
  assert.equal(isDegraded({ nic: 0, nacp: 11 }), false);
});

test('NIC 0 with NACp 9 is degraded', () => {
  assert.equal(isDegraded({ nic: 0, nacp: 9 }), true);
});

test('NIC 0 with unknown NACp is degraded', () => {
  assert.equal(isDegraded({ nic: 0, nacp: null }), true);
});

test('nothing reported is not degraded, it is unknown', () => {
  assert.equal(isDegraded({ nic: null, nacp: null }), false);
});

test('only one field known still classifies on that field', () => {
  assert.equal(isDegraded({ nic: null, nacp: 5 }), true);
  assert.equal(isDegraded({ nic: 5, nacp: null }), true);
  assert.equal(isDegraded({ nic: null, nacp: 9 }), false);
});

test('the thresholds are the app thresholds', async () => {
  const { GNSS_NIC_THRESHOLD, GNSS_NACP_THRESHOLD } = await import(
    '../../../src/layers/gnss/records.js'
  );
  assert.equal(isDegraded({ nic: GNSS_NIC_THRESHOLD - 1, nacp: 9 }), true);
  assert.equal(isDegraded({ nic: GNSS_NIC_THRESHOLD, nacp: 9 }), false);
  assert.equal(isDegraded({ nic: 8, nacp: GNSS_NACP_THRESHOLD - 1 }), true);
  assert.equal(isDegraded({ nic: 8, nacp: GNSS_NACP_THRESHOLD }), false);
});
