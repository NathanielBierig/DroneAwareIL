import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LOCAL_OVERLAY_COHORT_LIMIT } from '../data/localGeojsonCore.js';
import { isCalibratedAllocationRuntime } from '../../scripts/run-unit-tests.mjs';

/**
 * Phase-2 entry gate: a steady moving-source frame must not allocate in
 * proportion to the cohort it projects. The measurement runs in a
 * `--expose-gc` child (`worldOverlayAllocation.worker.mjs`) so the whole suite
 * does not need the flag, and the child reports GC-bracketed heap deltas over
 * ten chunks (a chunk delta is `allocated - collected`, so it can only ever
 * under-report; the median is immune to a single anomalous chunk).
 *
 * Budgets are per FRAME and per CANDIDATE, never per painted entry: above a
 * domain's `collisionCapacity` the painted count saturates while candidate
 * work keeps scaling, so a per-painted-entry budget silently relaxes exactly
 * where the cohort gets expensive.
 *
 * Two generic workloads bracket that boundary (`collisionCapacity` is 96),
 * and the Phase-2 workload registers both production local source ids with
 * their card entry shape and production-sized per-source cohorts:
 *
 *   profile              | entries | candidates | painted | median B/frame | B/candidate | frame budget
 *   ---------------------+---------+------------+---------+----------------+-------------+-------------
 *   generic below cap    |      60 |         60 |      60 |           3182 |        53.0 |       4,100
 *   generic above cap    |     250 |        250 |      96 |          10022 |        40.1 |      13,000
 *   local infrastructure |     320 |        320 |     192 |          39478 |       123.4 |      49,000
 *   infra + tracked      |     320 |        320 |     193 |          44665 |       139.6 |      55,000
 *   Phase 6 detection    |    5000 |       5000 |    5000 |  524191/600729 | 104.8/120.1 |     700,000
 *
 * The shared 154 B/candidate ceiling is a scaling backstop rather than a
 * workload-specific allowance. The tracked row swaps one infrastructure entry
 * for the followed aircraft's protected readout, with the production entry
 * factory and options. (Rows for upstream layers this map does not carry were
 * removed with those layers, 2026-12.)
 *
 * The Phase-6 row activates the production detection lane at Dense/100 over a
 * deterministic 5,000-observation, 2,500 km scene. All observations exercise
 * manual projection and batched bracket paint; the shipped global-view label
 * budget keeps the rich-callout cohort bounded. Repeated clean-process probes
 * expose two stable V8/GC regimes at 524,191 and 600,729 B/frame (104.8 and
 * 120.1 B/observation/frame). The slower regime remains below the unchanged
 * 154 ceiling with 28.2% headroom, while the 700 KB frame budget carries 16.5%
 * headroom. No detection exception is taken: the larger absolute frame budget
 * is the honest cost of preserving broad reticles for 5,000 live observations.
 *
 * History: the FIRMS migration introduced `anchor +/- leaderOffset` writes on
 * every pooled placement. Those computed doubles were boxed on the shared
 * frame path and inflated the three Phase-2 medians to 12,782 / 50,022 /
 * ~101,000 B/frame. Hoisting a signed Smi offset and applying it in the painter
 * fixed that regression. A separate saturated vertical-only queue revisit was
 * then profiled and fixed before this full table was re-derived.
 */
const WORKLOADS = [
  {
    name: 'below collision capacity',
    entries: 60,
    candidates: 60,
    maxBytesPerFrame: 4100,
    saturated: false,
  },
  {
    name: 'above collision capacity',
    entries: 250,
    candidates: 250,
    maxBytesPerFrame: 13_000,
    saturated: true,
  },
  {
    name: 'with both local infrastructure sources live',
    profile: 'local-infrastructure',
    entries: LOCAL_OVERLAY_COHORT_LIMIT * 2,
    candidates: LOCAL_OVERLAY_COHORT_LIMIT * 2,
    maxBytesPerFrame: 49_000,
    saturated: true,
  },
  {
    name: 'with infrastructure and a tracked readout live',
    profile: 'tracked',
    entries: LOCAL_OVERLAY_COHORT_LIMIT * 2,
    candidates: LOCAL_OVERLAY_COHORT_LIMIT * 2,
    maxBytesPerFrame: 55_000,
    saturated: true,
  },
  {
    name: 'with the Dense detection lane active over 5,000 observations',
    profile: 'phase6-detection',
    entries: 5_000,
    candidates: 5_000,
    maxBytesPerFrame: 700_000,
    detectionLabelBudget: 56,
    saturated: false,
  },
];

/** Scale-invariant ceiling shared by every production-shape workload. */
const MAX_BYTES_PER_CANDIDATE_PER_FRAME = 154;

const WORKER_PATH = fileURLToPath(new URL('./worldOverlayAllocation.worker.mjs', import.meta.url));

const CALIBRATED_ALLOCATION_RUNTIME = isCalibratedAllocationRuntime();

function runAllocationProbe(entryCount, profile = 'generic') {
  // Compile hot functions synchronously so the gate measures the calibrated
  // top optimization tier even when the parent unit suite is CPU-saturated.
  // With concurrent recompilation, the fixed frame warmup races TurboFan and
  // this worker nondeterministically measures a lower tier instead.
  const result = spawnSync(
    process.execPath,
    ['--expose-gc', '--no-concurrent-recompilation', WORKER_PATH],
    {
    encoding: 'utf8',
    timeout: 180_000,
    env: {
      ...process.env,
      GEV_ALLOC_ENTRIES: String(entryCount),
      GEV_ALLOC_PROFILE: profile,
    },
    },
  );
  if (result.error) throw new Error(`probe failed to spawn: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`probe exited with ${result.status}: ${String(result.stderr).slice(0, 400)}`);
  }
  const line = String(result.stdout).trim().split('\n').filter(Boolean).at(-1);
  if (!line) throw new Error('probe produced no output');
  let payload;
  try {
    payload = JSON.parse(line);
  } catch (error) {
    throw new Error(`probe output was not JSON: ${error.message}`);
  }
  if (payload.ok !== true) throw new Error(`probe unavailable: ${payload.reason}`);
  return payload;
}

for (const workload of WORKLOADS) {
  test(`steady moving-source frames stay in budget ${workload.name}`, (t) => {
    if (!CALIBRATED_ALLOCATION_RUNTIME) {
      return t.skip(`allocation budgets are calibrated for Node 24 or 26; running ${process.versions.node}`);
    }
    const payload = runAllocationProbe(workload.entries, workload.profile);

    // Workload guards: a probe that stopped painting, stopped re-solving, or
    // quietly shrank its cohort would report a flattering number for the wrong
    // reason. Painted count is deliberately NOT pinned to the entry count.
    assert.equal(payload.entryCount, workload.entries);
    assert.equal(payload.candidateCount, workload.candidates, 'bounded cohorts changed unexpectedly');
    assert.equal(payload.profile, workload.profile || 'generic');
    if (workload.detectionLabelBudget != null) {
      assert.equal(payload.detectionCollectiveLabelBudget, workload.detectionLabelBudget);
      assert.equal(payload.detectionSelectedCount, workload.detectionLabelBudget);
    }
    assert.ok(payload.paintedCount > 0, 'probe painted nothing');
    assert.ok(payload.solveCount > 0, 'probe never exercised an arbiter solve');
    assert.ok(payload.measuredFrames >= 400, 'probe measured too few frames');
    if (workload.saturated) {
      assert.ok(
        payload.paintedCount < payload.candidateCount,
        'workload was supposed to exceed the domain collision capacity',
      );
    }

    const report = `${payload.candidateCount} candidates / ${payload.paintedCount} painted`
      + `, median ${payload.medianBytesPerFrame.toFixed(0)} B/frame`
      + ` (max ${payload.maxBytesPerFrame.toFixed(0)})`
      + `, median ${payload.medianBytesPerCandidatePerFrame.toFixed(1)} B/candidate/frame`
      + ` over ${payload.measuredFrames} frames and ${payload.solveCount} solves`
      + `; chunks: ${payload.chunkBytesPerFrame.map((value) => value.toFixed(0)).join(', ')}`;

    assert.ok(
      payload.medianBytesPerFrame <= workload.maxBytesPerFrame,
      `world-overlay steady frame exceeded ${workload.maxBytesPerFrame} B/frame: ${report}`,
    );
    assert.ok(
      payload.medianBytesPerCandidatePerFrame <= MAX_BYTES_PER_CANDIDATE_PER_FRAME,
      `world-overlay steady frame exceeded ${MAX_BYTES_PER_CANDIDATE_PER_FRAME} B/candidate: ${report}`,
    );
  });
}
