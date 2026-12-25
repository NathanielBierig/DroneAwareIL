/**
 * @module data/geojsonPins
 * @description The plain map pin an imported point stands on, drawn as the
 * default renderer's GeoJSON loader drew it: its pin shape in the marker
 * colour, outlined in that colour brightened.
 */

/** The pin's outline, in its own 24-unit box. */
const PIN_PATH =
  'M6.72 0.422L17.28 0.422C18.553 0.422 19.577 1.758 19.577 3.415L19.577 10.973' +
  'C19.577 12.63 18.553 13.966 17.282 13.966L14.386 14.008L11.826 23.578L9.614 14.008' +
  'L6.719 13.965C5.446 13.983 4.422 12.629 4.422 10.972L4.422 3.416C4.423 1.76 5.447 0.423 6.718 0.423Z';

/** A colour channel as a CSS byte, as the default renderer writes one. */
const cssByte = (value) => (value === 1 ? 255 : (value * 256) | 0);

/** `rgba` brightened by 0.6, as the pin's outline is. */
const brighter = (rgba) => [
  1 - (1 - rgba[0]) * 0.4,
  1 - (1 - rgba[1]) * 0.4,
  1 - (1 - rgba[2]) * 0.4,
  rgba[3],
];

/** `[r, g, b, a]` as the plain pin has always written it, alpha and all. */
const svgCss = ([r, g, b, a]) =>
  `rgba(${cssByte(r)},${cssByte(g)},${cssByte(b)},${a})`;

/**
 * The plain pin at `size` pixels in `rgba`, as SVG.
 * @param {number[]} rgba
 * @param {number} size
 * @returns {{svg: string}}
 */
export function plainPin(rgba, size) {
  return {
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">` +
      `<path d="${PIN_PATH}" fill="${svgCss(rgba)}" stroke="${svgCss(brighter(rgba))}" stroke-width="0.846"/></svg>`,
  };
}
