import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NIGHT_STAGES,
  PHONE_MAX_WIDTH,
  STREET_LOOK,
  STREET_MIN_LEVEL,
  applyNightLook,
  drawStreetTile,
  lookStages,
  streetMinLevel,
  streetTilesFor,
} from './streetDetail.js';

test('the street map starts about a city: level 11 on a laptop, 10 on a phone (owner, after two demo rounds)', () => {
  assert.deepEqual({ ...STREET_MIN_LEVEL }, { phone: 10, desktop: 11 });
  assert.equal(streetMinLevel(1440), 11);
  assert.equal(streetMinLevel(PHONE_MAX_WIDTH), 11);
  assert.equal(streetMinLevel(PHONE_MAX_WIDTH - 1), 10);
  assert.equal(streetMinLevel(375), 10);
  assert.equal(
    streetMinLevel(undefined),
    12,
    'unknown width counts as desktop',
  );
  assert.deepEqual(
    streetTilesFor({ x: 1, y: 1, level: 10 }),
    [],
    'desktop by default',
  );
  assert.equal(streetTilesFor({ x: 1, y: 1, level: 11 }).length, 4);
  assert.equal(streetTilesFor({ x: 1, y: 1, level: 10 }, 512, 10).length, 4);
});

test('one 512 px outline tile is the 2x2 OpenStreetMap tiles one level deeper', () => {
  const parts = streetTilesFor({ x: 610, y: 415, level: 10 }, 512, 10);
  assert.deepEqual(
    parts.map((p) => [p.url, p.dx, p.dy, p.size]),
    [
      ['https://tile.openstreetmap.org/11/1220/830.png', 0, 0, 256],
      ['https://tile.openstreetmap.org/11/1221/830.png', 256, 0, 256],
      ['https://tile.openstreetmap.org/11/1220/831.png', 0, 256, 256],
      ['https://tile.openstreetmap.org/11/1221/831.png', 256, 256, 256],
    ],
  );
});

test("past OpenStreetMap's deepest level one tile is stretched, never a missing level", () => {
  const parts = streetTilesFor({ x: 5, y: 7, level: 19 }, 512, 10);
  assert.deepEqual(
    parts.map((p) => [p.url, p.size]),
    [['https://tile.openstreetmap.org/19/5/7.png', 512]],
  );
});

/** A CSS filter chain, step by step with the clamps CSS applies, for one colour. */
const clamp = (v) => Math.min(1, Math.max(0, v));
const mul = (m, c) =>
  m.map((row) => clamp(row[0] * c[0] + row[1] * c[1] + row[2] * c[2]));
const css = {
  invert: () => (c) => c.map((v) => 1 - v),
  brightness: (b) => (c) => c.map((v) => clamp(v * b)),
  contrast: (k) => (c) => c.map((v) => clamp(v * k + 0.5 - 0.5 * k)),
  saturate: (s) => (c) =>
    mul(
      [
        [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
        [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
        [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
      ],
      c,
    ),
  sepia: (a) => (c) => {
    const k = 1 - a;
    return mul(
      [
        [0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k],
        [0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k],
        [0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k],
      ],
      c,
    );
  },
  hue180: () => (c) => {
    const co = -1,
      si = 0;
    return mul(
      [
        [
          0.213 + co * 0.787 - si * 0.213,
          0.715 - co * 0.715 - si * 0.715,
          0.072 - co * 0.072 + si * 0.928,
        ],
        [
          0.213 - co * 0.213 + si * 0.143,
          0.715 + co * 0.285 + si * 0.14,
          0.072 - co * 0.072 - si * 0.283,
        ],
        [
          0.213 - co * 0.213 - si * 0.787,
          0.715 - co * 0.715 + si * 0.715,
          0.072 + co * 0.928 + si * 0.072,
        ],
      ],
      c,
    );
  },
};
/** The comparison page's CSS filters, as written there. */
const CSS_LOOKS = {
  D: [css.invert(), css.hue180(), css.brightness(0.9), css.contrast(0.9)],
  E: [css.brightness(0.55), css.saturate(0.85), css.contrast(1.1)],
  F: [
    css.brightness(0.42),
    css.saturate(0.7),
    css.contrast(1.25),
    css.sepia(0.15),
    css.hue180(),
  ],
};
const viaCss = (name, rgb) =>
  CSS_LOOKS[name]
    .reduce(
      (c, step) => step(c),
      rgb.map((v) => v / 255),
    )
    .map((v) => Math.round(v * 255));

// OSM's land, park green, water blue, road white and a dark label.
const OSM_COLOURS = [
  [242, 239, 233],
  [200, 250, 204],
  [170, 211, 223],
  [255, 255, 255],
  [40, 40, 40],
];

for (const name of ['D', 'E', 'F'])
  test(`look ${name} matches the comparison page's CSS filter, within a few levels`, () => {
    for (const colour of OSM_COLOURS) {
      const data = new Uint8ClampedArray([...colour, 255]);
      applyNightLook(data, lookStages(name));
      const want = viaCss(name, colour);
      for (let i = 0; i < 3; i += 1)
        assert.ok(
          Math.abs(data[i] - want[i]) <= 6,
          `${name} ${colour} -> ${[...data]} vs ${want}`,
        );
      assert.equal(data[3], 255, 'alpha kept');
    }
  });

test('the look in use is D (owner: test D after F), and it is dark', () => {
  assert.equal(STREET_LOOK, 'D');
  assert.deepEqual(NIGHT_STAGES, lookStages('D'));
  const data = new Uint8ClampedArray([242, 239, 233, 255]);
  applyNightLook(data);
  assert.ok(data[0] + data[1] + data[2] < 3 * 110, String([...data]));
});

function fakeCtx() {
  const calls = [];
  const store = new Uint8ClampedArray(4 * 4 * 4).fill(200);
  return {
    calls,
    drawImage: (...a) => calls.push(['drawImage', ...a.slice(1)]),
    getImageData: (x, y, w, h) => ({
      data: store.slice(0, w * h * 4 > store.length ? store.length : w * h * 4),
    }),
    putImageData: (img) => calls.push(['putImageData', img.data[0]]),
    clearRect: () => calls.push(['clearRect']),
  };
}

test('drawStreetTile draws the four tiles and darkens them', async () => {
  const ctx = fakeCtx();
  const closed = [];
  const loadImage = async (url) => ({ url, close: () => closed.push(url) });
  const ok = await drawStreetTile(
    ctx,
    { x: 610, y: 415, level: 10 },
    { size: 512, minLevel: 10, loadImage },
  );
  assert.equal(ok, true);
  assert.equal(ctx.calls.filter((c) => c[0] === 'drawImage').length, 4);
  const put = ctx.calls.find((c) => c[0] === 'putImageData');
  assert.ok(put && put[1] < 200, 'the pixels were darkened');
  assert.equal(closed.length, 4, 'each bitmap is released');
});

test('drawStreetTile leaves the tile to the plain outline below the switch or on a failed tile', async () => {
  const ctx = fakeCtx();
  assert.equal(
    await drawStreetTile(
      ctx,
      { x: 1, y: 1, level: 9 },
      { loadImage: async () => ({}) },
    ),
    false,
  );
  assert.equal(
    await drawStreetTile(
      ctx,
      { x: 610, y: 415, level: 10 },
      {
        minLevel: 10,
        loadImage: async () => {
          throw new Error('404');
        },
      },
    ),
    false,
  );
  assert.equal(ctx.calls.length, 0, 'nothing drawn');
});

test('a canvas the browser will not read back is cleared and left to the plain outline', async () => {
  const ctx = fakeCtx();
  ctx.getImageData = () => {
    throw new Error('tainted');
  };
  const ok = await drawStreetTile(
    ctx,
    { x: 610, y: 415, level: 10 },
    { minLevel: 10, loadImage: async () => ({}) },
  );
  assert.equal(ok, false);
  assert.ok(ctx.calls.some((c) => c[0] === 'clearRect'));
});
