import assert from 'node:assert/strict';
import test from 'node:test';
import * as Cesium from 'cesium';
import { createOutlineImagery } from './outlineImagery.js';

function fakeCanvasFactory() {
  const made = [];
  const createCanvas = (width, height) => {
    const log = [];
    const ctx = { log };
    for (const m of [
      'save', 'restore', 'beginPath', 'rect', 'clip', 'moveTo', 'lineTo', 'closePath',
      'fill', 'stroke', 'setLineDash', 'fillRect', 'fillText', 'strokeText', 'arc',
    ])
      ctx[m] = (...a) => log.push({ m, a });
    const canvas = { width, height, getContext: () => ctx, ctx };
    made.push(canvas);
    return canvas;
  };
  return { createCanvas, made };
}

test('it is a web-mercator imagery provider with 512 px tiles', () => {
  const { createCanvas } = fakeCanvasFactory();
  const provider = createOutlineImagery({ createCanvas });
  assert.ok(provider.tilingScheme instanceof Cesium.WebMercatorTilingScheme);
  assert.equal(provider.tileWidth, 512);
  assert.equal(provider.tileHeight, 512);
  assert.equal(provider.minimumLevel, 0);
  assert.ok(provider.maximumLevel >= 12);
  assert.equal(provider.hasAlphaChannel, false);
});

test('it reports failed tiles through an error event, as Cesium providers do', () => {
  const provider = createOutlineImagery({ createCanvas: fakeCanvasFactory().createCanvas });
  assert.ok(provider.errorEvent instanceof Cesium.Event);
});

test('it carries the Natural Earth credit', () => {
  const provider = createOutlineImagery({ createCanvas: fakeCanvasFactory().createCanvas });
  assert.match(provider.credit.html, /Natural Earth/);
});

test('requestImage draws the tile on a canvas of the tile size and returns it', async () => {
  const { createCanvas, made } = fakeCanvasFactory();
  const provider = createOutlineImagery({ createCanvas });
  const image = await provider.requestImage(155, 105, 8);
  assert.equal(made.length, 1);
  assert.equal(image, made[0]);
  assert.equal(image.width, 512);
  assert.equal(image.height, 512);
  assert.ok(image.ctx.log.some((c) => c.m === 'fillRect'), 'something was painted');
});

test('picking a feature on the base map answers nothing (it has none)', async () => {
  const provider = createOutlineImagery({ createCanvas: fakeCanvasFactory().createCanvas });
  const picked = await provider.pickFeatures(1, 1, 1, 0, 0);
  assert.ok(picked === undefined || (Array.isArray(picked) && picked.length === 0));
});

test('a tile that cannot be drawn rejects the request (Cesium counts it on errorEvent itself, once)', async () => {
  const provider = createOutlineImagery({
    createCanvas: () => {
      throw new Error('no canvas');
    },
  });
  let raised = 0;
  provider.errorEvent.addEventListener(() => {
    raised += 1;
  });
  await assert.rejects(() => provider.requestImage(1, 1, 1), /no canvas/);
  assert.equal(raised, 0, 'the provider must not also raise it, or failures count twice');
});
