import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateEvents } from './events.mjs';

const EVENTS = JSON.parse(
  readFileSync(new URL('./events.json', import.meta.url), 'utf8'),
);

test('the committed event table is valid', () => {
  assert.doesNotThrow(() => validateEvents(EVENTS));
});

test('every event names a dated, linked source', () => {
  for (const e of EVENTS.events) {
    assert.match(e.source.accessed, /^\d{4}-\d{2}-\d{2}$/, e.id);
    assert.match(e.source.url, /^https:\/\//, e.id);
    assert.ok(e.source.name.length > 10, e.id);
    assert.ok(e.confidence.length > 10, `${e.id} states its confidence`);
  }
});

test('the table states that agreement with GPSJam is not evidence', () => {
  assert.match(EVENTS.note, /not evidence/i);
});

test('an event with an unknown kind is rejected', () => {
  const bad = structuredClone(EVENTS);
  bad.events[0].kind = 'maybe';
  assert.throws(() => validateEvents(bad), /kind/);
});

test('a positive event without days is rejected', () => {
  const bad = structuredClone(EVENTS);
  bad.events[0].days = [];
  assert.throws(() => validateEvents(bad), /days/);
});

test('a controlled test needs test, baseline and post days', () => {
  const bad = structuredClone(EVENTS);
  delete bad.events.find((e) => e.kind === 'controlled-test').baselineDays;
  assert.throws(() => validateEvents(bad), /baselineDays/);
});

test('a malformed day is rejected', () => {
  const bad = structuredClone(EVENTS);
  bad.events[0].days = ['16 Oct 2023'];
  assert.throws(() => validateEvents(bad), /day/i);
});

test('test, baseline and post days do not overlap', () => {
  const bad = structuredClone(EVENTS);
  const t = bad.events.find((e) => e.kind === 'controlled-test');
  t.baselineDays = [...t.baselineDays, t.testDays[0]];
  assert.throws(() => validateEvents(bad), /overlap/i);
});

test('an unknown region is rejected', () => {
  const bad = structuredClone(EVENTS);
  bad.events[0].region = 'mars';
  assert.throws(() => validateEvents(bad), /region/);
});

test('duplicate event ids are rejected', () => {
  const bad = structuredClone(EVENTS);
  bad.events[1].id = bad.events[0].id;
  assert.throws(() => validateEvents(bad), /duplicate/i);
});
