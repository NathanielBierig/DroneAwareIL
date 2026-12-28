/** Pauses (ms) between retries of a failed zone load; the last one repeats. */
export const ZONE_RETRY_DELAYS_MS = Object.freeze([
  2_000, 4_000, 8_000, 16_000, 32_000, 60_000,
]);

/**
 * One pending retry at a time, each pause longer than the one before.
 * `reset` cancels it and starts again from the shortest pause.
 */
export function createRetry(delays = ZONE_RETRY_DELAYS_MS) {
  let timer = null;
  let attempt = 0;
  return {
    schedule(run) {
      if (timer !== null) return;
      const delay = delays[Math.min(attempt++, delays.length - 1)];
      timer = setTimeout(() => {
        timer = null;
        run();
      }, delay);
      // A pending retry never keeps a Node process (a test run) alive.
      timer?.unref?.();
    },
    reset() {
      clearTimeout(timer);
      timer = null;
      attempt = 0;
    },
  };
}
