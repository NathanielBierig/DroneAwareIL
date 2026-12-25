import assert from 'node:assert/strict';
import test from 'node:test';
import { scopeBriefingCss } from './scopeCss.js';

test('the css is wrapped in the sidebar selector using native nesting', () => {
  const out = scopeBriefingCss('h1 { color: red; }', '#region-sidebar');
  assert.match(out, /^#region-sidebar \{/);
  assert.match(out, /h1 \{ color: red; \}/);
  assert.ok(out.trim().endsWith('}'));
});

test(':root and body rules apply to the sidebar itself', () => {
  const out = scopeBriefingCss(':root { --a: 1; }\nbody { margin: 0; }', '#s');
  assert.match(out, /& \{ --a: 1; \}/);
  assert.match(out, /& \{ margin: 0; \}/);
  assert.doesNotMatch(out, /:root|body/);
});

test(':root with a pseudo class keeps it, on the sidebar itself', () => {
  const out = scopeBriefingCss(
    ":root:not([data-theme='dark']) { --a: 1; }",
    '#s',
  );
  assert.match(out, /&:not\(\[data-theme='dark'\]\) \{ --a: 1; \}/);
});

test('the print blocks are dropped: they are for the briefing page', () => {
  const css =
    ":root { --a: 1; }\n@media print {\n  :root:not([data-theme='dark']) { --a: 2; }\n  .x { y: z; }\n}\n.keep { k: v; }";
  const out = scopeBriefingCss(css, '#s');
  assert.doesNotMatch(out, /@media print/);
  assert.doesNotMatch(out, /--a: 2/);
  assert.match(out, /\.keep \{ k: v; \}/);
});

test('other media queries are kept', () => {
  const out = scopeBriefingCss(
    '@media (max-width: 560px) { .a { b: c; } }',
    '#s',
  );
  assert.match(out, /@media \(max-width: 560px\)/);
});

test('words that merely contain body or root are left alone', () => {
  const out = scopeBriefingCss('.body-x { a: b; } .rooted { c: d; }', '#s');
  assert.match(out, /\.body-x/);
  assert.match(out, /\.rooted/);
});

test("page-level layout is the caller's job: a main width rule is kept as is", () => {
  const out = scopeBriefingCss(
    'main { width: min(880px, 100% - 32px); }',
    '#s',
  );
  assert.match(out, /main \{ width: min\(880px, 100% - 32px\); \}/);
});

test('the briefing sheet has no light screen theme, only the paper one', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(
    new URL('../briefing/briefing.css', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.match(css, /@media print \{\s*:root/);
  assert.doesNotMatch(scopeBriefingCss(css, '#s'), /@media print/);
});
