// Build the standalone preview page: docs/demo/artifact/index.html.
// Bundles tools/artifact/entry.js (the real briefing code) with esbuild and inlines
// it with the project's briefing CSS, the page CSS and the aircraft chips.
// The page reads snapshot.json beside it (make-snapshot.mjs writes that file).
// Usage: node tools/artifact/build-artifact.mjs
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { AIRCRAFT_PROFILES, DEFAULT_AIRCRAFT_ID } from '../../src/briefing/profiles.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const outFile = path.join(root, 'docs', 'demo', 'artifact', 'index.html');

const bundle = await build({
  entryPoints: [path.join(here, 'entry.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2022',
  write: false,
  logLevel: 'warning',
});
// A literal closing script tag inside inline JS would end the script early.
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

// The project's briefing CSS plus this page's CSS. The light theme must also apply
// when a viewer picks it explicitly (data-theme="light"), so copy each light-theme
// block's declarations into a [data-theme="light"] rule.
let css = readFileSync(path.join(root, 'src/briefing/briefing.css'), 'utf8') + readFileSync(path.join(here, 'artifact.css'), 'utf8');
const lightBodies = [...css.matchAll(/@media \(prefers-color-scheme: light\) \{\s*:root:not\(\[data-theme='dark'\]\) \{([^}]*)\}\s*\}/g)].map((m) => m[1]);
if (!lightBodies.length) throw new Error('No light theme blocks found to mirror');
css += `\n:root[data-theme="light"] {${lightBodies.join('')}}\n`;
// The skeleton sets a light colour scheme; this design is dark first.
css = css.replace('color-scheme: dark;', 'color-scheme: dark;');

const chips = AIRCRAFT_PROFILES.map(
  (p) =>
    `          <label class="chip"><input type="radio" name="aircraft" value="${p.id}"${p.id === DEFAULT_AIRCRAFT_ID ? ' checked' : ''} /><span>${p.name}</span></label>`,
).join('\n');

const html = readFileSync(path.join(here, 'template.html'), 'utf8')
  .replace('{{CSS}}', () => css)
  .replace('{{CHIPS}}', () => chips)
  .replace('{{JS}}', () => js);
writeFileSync(outFile, html);
console.log(`Wrote ${path.relative(root, outFile)}: ${Math.round(statSync(outFile).size / 1024)} KB (script ${Math.round(js.length / 1024)} KB)`);
