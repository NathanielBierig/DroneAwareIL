# Known test failures on Windows (pre-existing, not ours)

Measured 2026-11-22 on Node 26.13.1, Windows 11, on clean upstream `HEAD` (stashed our changes and ran each file alone).

| File | Failures | Likely cause |
|---|---|---|
| `src/queries/heights.test.mjs` | 1 | not investigated |
| `src/render/cesium/internals.test.mjs` | 1 | not investigated (source-scan test, probably path separators) |
| `src/render/contract/contract.test.mjs` | 4 | not investigated |
| `src/render/unboundCamera.test.mjs` | 10 | not investigated |

Total 16. Gate for our work: no NEW failures versus this list. Fixed on the way: `src/data/inputOwnership.test.mjs` (path separators), and `npm test` itself (command line too long on Windows; now batched, and it runs every batch).

Flaky under full-suite load (passes alone, with and without our changes): `src/tools/mcpPanelKey.test.mjs` "concurrent malformed-file repairs return the same persisted key".
