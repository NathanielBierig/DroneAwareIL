// Issue 90: a browser that refuses the clipboard still gets the link.
import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { StyleManager } from './applicationShell.js';
import { showShareLink } from './shareFallback.js';

const href = 'https://gev.example/share/AQc';
const dialogs = () => document.querySelectorAll('dialog.share-fallback');

test('a refused clipboard says so and shows the link to copy by hand', async () => {
  const toasts = [];
  await StyleManager.prototype._share.call({
    services: {},
    shareLinkManager: {
      copyLink: async () => false,
      buildLink: () => href,
    },
    _disposed: false,
    _showToast: (message) => toasts.push(message),
  });
  assert.deepEqual(toasts, ['Copy failed']);
  const [dialog] = dialogs();
  assert.ok(dialog.hasAttribute('open'));
  assert.equal(dialog.querySelector('input').value, href);
  assert.ok(dialog.textContent.includes('Copy this link:'));
  dialog.querySelector('button').click();
});

test('there is one dialog at a time, and Close removes it', async () => {
  showShareLink(href);
  showShareLink(href);
  assert.equal(dialogs().length, 1);
  dialogs()[0].querySelector('button').click();
  // The close event is queued.
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(dialogs().length, 0);
});
