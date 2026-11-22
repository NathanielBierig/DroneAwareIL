// The ground-truth event table for validation, and its checks.
import { readFileSync } from 'node:fs';
import { dayStartEpoch } from '../ingest-day.mjs';

const KINDS = ['positive', 'controlled-test'];
const REGIONS = ['israel', 'control', 'andoya'];

function checkDays(id, field, days) {
  if (!Array.isArray(days) || days.length === 0)
    throw new Error(`${id}: ${field} must be a non-empty list of days`);
  for (const day of days) {
    try {
      dayStartEpoch(day);
    } catch {
      throw new Error(`${id}: ${field} has a malformed day: ${day}`);
    }
  }
}

/** Throws a plain Error naming the event and field when the table is invalid. */
export function validateEvents(table) {
  if (!table || !Array.isArray(table.events)) throw new Error('events: a list is required');
  const seen = new Set();
  for (const e of table.events) {
    if (seen.has(e.id)) throw new Error(`${e.id}: duplicate event id`);
    seen.add(e.id);
    if (!KINDS.includes(e.kind)) throw new Error(`${e.id}: unknown kind ${e.kind}`);
    if (!REGIONS.includes(e.region)) throw new Error(`${e.id}: unknown region ${e.region}`);
    if (!e.source?.url || !e.source?.name || !e.source?.accessed)
      throw new Error(`${e.id}: source needs name, url and accessed`);
    if (!e.confidence) throw new Error(`${e.id}: confidence must be stated`);
    if (e.kind === 'positive') checkDays(e.id, 'days', e.days);
    if (e.kind === 'controlled-test') {
      for (const field of ['testDays', 'baselineDays', 'postDays']) checkDays(e.id, field, e[field]);
      const all = [...e.testDays, ...e.baselineDays, ...e.postDays];
      if (new Set(all).size !== all.length)
        throw new Error(`${e.id}: test, baseline and post days overlap`);
    }
  }
  return table;
}

/** Load and validate an events file. */
export function loadEvents(path) {
  return validateEvents(JSON.parse(readFileSync(path, 'utf8')));
}
