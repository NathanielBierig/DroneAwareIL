// Small statistics for the validation write-up. No dependencies.

const Z95 = 1.96;

/**
 * Wilson score interval for a proportion. Better than the normal
 * approximation for small samples and for proportions near 0 or 1.
 *
 * @param {number} successes
 * @param {number} n
 * @param {number} [z] Normal quantile (1.96 is 95%).
 * @returns {{successes: number, n: number, p: number, low: number, high: number}}
 */
export function wilsonInterval(successes, n, z = Z95) {
  if (!Number.isInteger(successes) || !Number.isInteger(n) || successes < 0 || successes > n)
    throw new RangeError(`Impossible counts: ${successes} of ${n}`);
  if (n === 0) return { successes, n, p: NaN, low: NaN, high: NaN };
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return {
    successes,
    n,
    p,
    low: Math.max(0, centre - half),
    high: Math.min(1, centre + half),
  };
}

/**
 * Newcombe's hybrid-score interval (method 10) for a difference of two
 * proportions, p1 - p2. Built from the two Wilson intervals; behaves well at
 * small counts. Reference: Newcombe, Statistics in Medicine 17 (1998).
 */
export function newcombeDifference(x1, n1, x2, n2, z = Z95) {
  if (n1 === 0 || n2 === 0) return { diff: NaN, low: NaN, high: NaN };
  const a = wilsonInterval(x1, n1, z);
  const b = wilsonInterval(x2, n2, z);
  const diff = a.p - b.p;
  return {
    diff,
    low: diff - Math.sqrt((a.p - a.low) ** 2 + (b.high - b.p) ** 2),
    high: diff + Math.sqrt((a.high - a.p) ** 2 + (b.p - b.low) ** 2),
  };
}
