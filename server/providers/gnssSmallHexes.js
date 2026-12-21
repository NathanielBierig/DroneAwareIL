import {
  cellToLatLng,
  greatCircleDistance,
  gridDisk,
  latLngToCell,
} from 'h3-js';
import { REGION_BBOX, inRegion } from '../../src/config/region.js';
import {
  GNSS_SMALL_H3_RESOLUTION,
  GNSS_SMALL_RADIUS_KM,
} from '../../src/layers/gnss/records.js';

/**
 * The small hexes one aircraft counts in (issue 41): every region hex whose
 * centre is within 20 km of it. Research: docs/research/smaller-hexes.md.
 * `bbox` is the map region; the validation passes its own research regions.
 */
export function smallCellsNear({ lat, lon }, bbox = REGION_BBOX) {
  return gridDisk(latLngToCell(lat, lon, GNSS_SMALL_H3_RESOLUTION), 2).filter(
    (id) => {
      const [clat, clon] = cellToLatLng(id);
      return (
        inRegion(clat, clon, bbox) &&
        greatCircleDistance([lat, lon], [clat, clon], 'km') <=
          GNSS_SMALL_RADIUS_KM
      );
    },
  );
}
