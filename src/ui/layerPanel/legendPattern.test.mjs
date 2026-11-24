import '../../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const radioCss = readFileSync(
  new URL('../styles/radio.css', import.meta.url),
  'utf8',
);

const legend = [
  { label: 'High', color: '#6d28d9', pattern: 'solid' },
  { label: 'Medium', color: '#8b5cf6', pattern: 'dots' },
  { label: 'Normal', color: '#94a3b8', pattern: 'none' },
  { label: 'Thin', color: '#8b949e', pattern: 'hatch' },
  { label: 'None', color: '#6e7681', pattern: 'cross' },
  { label: 'Plain', color: '#abcdef' },
];

async function mountedSwatches() {
  const { LayerPanel } = await import('../layerPanel.js');
  document.body.replaceChildren();
  const container = document.body.appendChild(document.createElement('div'));
  const panel = new LayerPanel({
    getLayers: () => [
      {
        id: 'other',
        name: 'other',
        icon: '*',
        source: 'Source',
        enabled: true,
        showInTogglePanel: true,
        stats: {},
      },
    ],
    isEnabled: () => true,
    setEnabled: () => {},
    setLayerParams: () => {},
    hasRowControls: () => true,
    subscribeRowControls: () => {},
    getRowControls: () => ({ legend }),
  });
  panel.mount(container);
  const swatches = [...container.querySelectorAll('.data-toggle-legend-swatch')];
  return { swatches, destroy: () => panel.destroy() };
}

test('a legend entry with a pattern gets a swatch that draws it', async () => {
  const { swatches, destroy } = await mountedSwatches();
  try {
    assert.equal(swatches.length, 6);
    const kinds = swatches.map((el) => /pattern-(\w+)/.exec(el.className)?.[1] ?? null);
    assert.deepEqual(kinds, ['solid', 'dots', 'none', 'hatch', 'cross', null]);
  } finally {
    destroy();
    document.body.replaceChildren();
  }
});

test('a patterned swatch carries its colour as a variable, a plain one keeps its background', async () => {
  const { swatches, destroy } = await mountedSwatches();
  try {
    assert.match(swatches[1].getAttribute('style'), /--swatch:\s*#8b5cf6/);
    assert.match(swatches[5].getAttribute('style'), /background:\s*#abcdef/);
  } finally {
    destroy();
    document.body.replaceChildren();
  }
});

test('the stylesheet draws each pattern with gradients, no images to ship', () => {
  for (const name of ['solid', 'dots', 'none', 'hatch', 'cross'])
    assert.match(
      radioCss,
      new RegExp(String.raw`\.data-toggle-legend-swatch\.pattern-${name}\s*\{`),
      name,
    );
  assert.match(radioCss, /pattern-hatch\s*\{[^}]*repeating-linear-gradient/);
  assert.match(radioCss, /pattern-dots\s*\{[^}]*radial-gradient/);
});

test('a patterned swatch is a chip big enough to show the pattern, not the 6 px dot', () => {
  assert.match(
    radioCss,
    /\.data-toggle-legend-swatch\[class\*='pattern-'\]\s*\{[^}]*width:\s*1[0-9]px/,
  );
});
