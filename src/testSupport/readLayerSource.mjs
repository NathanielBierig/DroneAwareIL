import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Read actual component owners for structural regression assertions. */
export function readLayerSource(file) {
  const path = file instanceof URL ? fileURLToPath(file) : file;
  if (basename(path) !== 'flights.js') return readFileSync(path, 'utf8');
  const directory = join(dirname(path), '../layers/flights');
  // The aircraft layer draws through shared icon and model layers; they are
  // its code too.
  const shared = ['aircraftIconLayer.js', 'aircraftModelLayer.js'].map((name) =>
    join(dirname(path), name),
  );
  return readdirSync(directory)
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => join(directory, name))
    .concat(shared)
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}
