// Display helpers must not rewrite operator-typed scene/shot titles: only the
// generated "Scene N" / "Shot N" and the titles of recipe-sourced shots
// localize; everything else shows exactly as stored.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  displaySceneTitle,
  displayShotTitle,
} from './recipes.js';
import { setLocale } from '../i18n/index.js';

test.afterEach(() => setLocale('en'));

test('user-typed numbered titles keep their digits in en', () => {
  setLocale('en');
  assert.equal(
    displaySceneTitle({ id: 'scene-user', title: 'Scene 007' }),
    'Scene 007',
  );
  assert.equal(displayShotTitle('Shot 01'), 'Shot 01');
  // default generated names still work
  assert.equal(
    displaySceneTitle({ id: 'scene-user', title: 'Scene 3' }),
    'Scene 3',
  );
  assert.equal(displayShotTitle('Shot 2'), 'Shot 2');
});

test('generated numbered titles localize, typed ones with leading zeros do not', () => {
  setLocale('he');
  assert.equal(
    displaySceneTitle({ id: 'scene-user', title: 'Scene 3' }),
    'סצנה \u20683\u2069',
  );
  assert.equal(displayShotTitle('Shot 2'), 'שוט \u20682\u2069');
  assert.equal(
    displaySceneTitle({ id: 'scene-user', title: 'Scene 007' }),
    'Scene 007',
  );
  assert.equal(displayShotTitle('Shot 01'), 'Shot 01');
});

