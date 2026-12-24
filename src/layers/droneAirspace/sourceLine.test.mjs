import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../../i18n/index.js';
import { sourceLabel } from '../../ui/layerNames.js';
import { createDroneAirspaceLayer } from './index.js';

const layer = createDroneAirspaceLayer({
  source: { getSnapshot: async () => ({ features: [] }) },
});

test('the Layers source line names the AIP edition, the official link and NOTAM', () => {
  assert.equal(
    sourceLabel(layer.source),
    'AIP Israel ENR 5.1 (CAA, one edition) · OpenAIP · OurAirports (indicative) · latest official AIP: gov.il/en/pages/electronic-aip · consult NOTAM',
  );
});

test('Hebrew: the source line is translated around the CAA wording (issue 66)', () => {
  setLocale('he');
  try {
    const line = sourceLabel(layer.source);
    assert.match(line, /מהדורה אחת/, 'one edition, in Hebrew');
    assert.match(line, /AIP Israel ENR 5\.1/);
    assert.match(line, /gov\.il\/en\/pages\/electronic-aip/);
    assert.match(line, /consult NOTAM/);
    assert.match(line, /OpenAIP/);
    assert.doesNotMatch(line, /indicative|latest official/);
  } finally {
    setLocale('en');
  }
});
