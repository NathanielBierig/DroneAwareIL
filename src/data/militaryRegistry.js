import { createMilitaryRegistry } from '../layers/aircraft/classification.js';
import { createMilitarySource } from '../sources/live/standalone.js';

const registry = createMilitaryRegistry({ source: createMilitarySource() });
export const registerMilitaryIcaos = registry.registerMilitaryIcaos;
export const isMilitaryIcao = registry.isMilitaryIcao;
export const refreshMilitaryRegistryIfStale =
  registry.refreshMilitaryRegistryIfStale;

/** Configure classification from the same source used by the aircraft layer. */
export const configureMilitaryRegistrySource = registry.configureSource;
