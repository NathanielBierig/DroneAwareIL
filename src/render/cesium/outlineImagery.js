/**
 * @module render/cesium/outlineImagery
 * @description The "outline" map stack for the Cesium renderer: a Cesium
 * imagery provider that DRAWS each map tile in the browser (sea, land,
 * borders, a few names) from a small Natural Earth data file. No tile server,
 * no key, no third party, and it stays crisp at any zoom. Drawing is
 * `maps/outlineBasemap/draw.js`; this module is only the Cesium interface.
 *
 * Tiles are 512 px: a quarter as many to draw as 256 px ones. This provider
 * serves viewers with no renderer bound; the app itself draws the same map
 * through the renderer port's `canvas` imagery (`maps/globeEngine.js`). A
 * failed tile just rejects: Cesium's imagery layer
 * reports it to `errorEvent` itself (raising it here would count it twice
 * toward the OSM fallback).
 */
import * as Cesium from 'cesium';
import outlineData from '../../data/basemap/outlineBasemap.json' with { type: 'json' };
import { drawOutlineTile } from '../../maps/outlineBasemap/draw.js';

const TILE_SIZE = 512;
const MAX_LEVEL = 18;

function documentCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

class OutlineImageryProvider {
  constructor({ createCanvas, data }) {
    this._createCanvas = createCanvas;
    this._data = data;
    this._tilingScheme = new Cesium.WebMercatorTilingScheme();
    this._errorEvent = new Cesium.Event();
    this._credit = new Cesium.Credit(data.meta.credit);
  }

  get tilingScheme() {
    return this._tilingScheme;
  }
  get rectangle() {
    return this._tilingScheme.rectangle;
  }
  get tileWidth() {
    return TILE_SIZE;
  }
  get tileHeight() {
    return TILE_SIZE;
  }
  get minimumLevel() {
    return 0;
  }
  get maximumLevel() {
    return MAX_LEVEL;
  }
  get tileDiscardPolicy() {
    return undefined;
  }
  get errorEvent() {
    return this._errorEvent;
  }
  get credit() {
    return this._credit;
  }
  get proxy() {
    return undefined;
  }
  get hasAlphaChannel() {
    return false;
  }

  async requestImage(x, y, level) {
    const canvas = this._createCanvas(TILE_SIZE, TILE_SIZE);
    const ctx = canvas.getContext('2d');
    drawOutlineTile(ctx, { x, y, level, size: TILE_SIZE }, this._data);
    return canvas;
  }

  /** The base map has nothing to pick. */
  pickFeatures() {
    return undefined;
  }
}

/**
 * @param {{createCanvas?: (w: number, h: number) => object, data?: object}} [options]
 *   Both are for tests; the app passes none.
 */
export function createOutlineImagery({
  createCanvas = documentCanvas,
  data = outlineData,
} = {}) {
  return new OutlineImageryProvider({ createCanvas, data });
}
