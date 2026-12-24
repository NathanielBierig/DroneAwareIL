// Refusals and failures that source modules produce in English reach
// the page translated — through a placeholder at the point of display, or
// through a catalog entry when the text is stored as data.
import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale, t, translateKnown } from '../i18n/index.js';
import { createWeatherSource } from '../layers/weather/source.js';

for (const locale of ['he']) {
  test(`${locale}: a weather manifest timeout is shown translated`, async () => {
    const source = createWeatherSource({
      fetchImpl: (_url, { signal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        ),
      timeoutMs: 10,
    });
    let message = null;
    try {
      await source.getSnapshot({ product: 'radar' });
    } catch (error) {
      message = error.message;
    }
    assert.equal(message, 'Weather request timed out', 'stored in English');
    setLocale(locale);
    try {
      // The layer shows `t(problem)` (weather/index.js presentWeatherProblem).
      assert.notEqual(t(message), message, 'should be translated');
      assert.notEqual(translateKnown(message), message);
    } finally {
      setLocale('en');
    }
  });
}
