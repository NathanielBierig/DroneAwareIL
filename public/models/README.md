# Bundled 3D Models

Every 3D model shipped in this directory is one of the project's procedural
fleet models under [`fleet/`](fleet/): aircraft, helicopters, and a few other
airborne and ground objects. They are generated from code by the project
maintainers, contain no third-party artwork, and are covered by the
repository's [MIT license](../../LICENSE) like the source code.

| Path | What it holds |
|---|---|
| `fleet/catalog.json` | Every model by name: its file, category, built length, beam and bounds (metres, in Cesium's Z-up model frame: x along the length with the nose toward −X, y across the beam, z up), the clearance below its origin, and its 2D icon class. |
| `fleet/types.json` | Which model draws which vehicle, and at what length: ICAO aircraft and helicopter type codes and ADS-B emitter categories, with the defaults. |
| `fleet/aircraft/`, `fleet/helicopters/`, `fleet/other/` | The models, one GLB each (EXT_meshopt_compression and KHR_mesh_quantization, vertex colours, no textures). |

How the layers use them:

- Each layer draws a vehicle with the model its type selects, scaled to the
  type's published length, so every model is drawn life size. Ground objects, balloons and obstacles in
  the `other` category are drawn at the size they are built.
- An aircraft model's origin is its axis; it stands that model's scaled
  clearance above the ground.
- The whole set loads once, up front, when a layer that draws it starts; no
  model is fetched while a session runs.

`src/data/fleetModels.js` reads the set and chooses each vehicle's model;
`src/data/fleetModels.test.mjs` checks that every model `types.json` names is
in the catalog and on disk, and that no GLB exceeds 3 MB.
