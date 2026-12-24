import assert from 'node:assert/strict';
import test from 'node:test';
import { coreTools } from '../index.js';

test('every core tool is a read-only query with a unique name', () => {
  const names = coreTools.map((tool) => tool.name);
  assert.equal(new Set(names).size, names.length);
  for (const tool of coreTools) {
    assert.equal(tool.kind, 'query', tool.name);
    assert.equal(tool.annotations.readOnlyHint, true, tool.name);
    assert.ok(tool.requires.length > 0, tool.name);
  }
});
