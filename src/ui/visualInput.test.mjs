import assert from 'node:assert/strict';
import test from 'node:test';
// Generated parameter rows render through Vue: styleParameters.test.mjs.
import { bindApplicationShortcuts } from './visualInput.js';

class Element {
  constructor(tagName = 'DIV', ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.listeners = new Map();
    this.attributes = new Map();
  }
  addEventListener(type, listener, capture) {
    assert.notEqual(
      capture,
      true,
      'these controls must not preempt capture-phase surfaces',
    );
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type, event = {}) {
    for (const listener of [...(this.listeners.get(type) || [])])
      listener(event);
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  append(...children) {
    this.children.push(...children);
  }
  appendChild(child) {
    this.children.push(child);
  }
  replaceChildren(...children) {
    this.children = children;
  }
  matches() {
    return ['INPUT', 'SELECT', 'TEXTAREA'].includes(this.tagName);
  }
}

function shortcuts() {
  const documentRef = new Element();
  const searchInput = new Element();
  const calls = [];
  const actions = {
    dismissSearch: (...args) => calls.push(['dismissSearch', ...args]),
    toggleLayers: (...args) => calls.push(['toggleLayers', ...args]),
  };
  const controller = bindApplicationShortcuts({
    documentRef,
    searchInput,
    actions,
  });
  const press = (key, target = new Element(), rest = {}) =>
    documentRef.emit('keydown', { key, target, ...rest });
  return { documentRef, searchInput, calls, controller, press };
}

// Issue 4: keys that led to upstream features this map hides (visual styles,
// the HUD, globe orbit, clean view, detection boxes, CCTV) do nothing.
const HIDDEN_FEATURE_KEYS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  'h',
  'H',
  'o',
  'O',
  'v',
  'V',
  'd',
  'D',
  'c',
  'C',
];

test('keys to hidden upstream features run nothing', () => {
  const documentRef = new Element();
  const actions = new Proxy(
    {},
    {
      get(_, name) {
        return () => assert.fail(`a hidden-feature key ran ${String(name)}`);
      },
    },
  );
  bindApplicationShortcuts({
    documentRef,
    searchInput: new Element(),
    actions,
  });
  for (const key of HIDDEN_FEATURE_KEYS)
    documentRef.emit('keydown', { key, target: new Element() });
});

test('f still opens and closes the layer key, in either case', () => {
  const f = shortcuts();
  for (const key of ['f', 'F', ...HIDDEN_FEATURE_KEYS, '7', 'Space'])
    f.press(key);
  assert.deepEqual(f.calls, [['toggleLayers'], ['toggleLayers']]);
});

for (const tag of ['INPUT', 'SELECT', 'TEXTAREA']) {
  test(`${tag} retains native editing, while Escape reaches search dismissal`, () => {
    const f = shortcuts();
    for (const key of ['f', ...HIDDEN_FEATURE_KEYS])
      f.press(key, new Element(tag));
    assert.deepEqual(f.calls, []);
    f.press('Escape', new Element(tag));
    assert.deepEqual(f.calls, [['dismissSearch']]);
  });
}

test('the supplied search target retains editing even without form markup', () => {
  const f = shortcuts();
  f.press('f', f.searchInput);
  f.press('Escape', f.searchInput);
  assert.deepEqual(f.calls, [['dismissSearch']]);
});

test('a held key still repeats its shortcut, and Shift is not a chord', () => {
  const f = shortcuts();
  f.press('f', new Element(), { repeat: true });
  f.press('F', new Element(), { shiftKey: true });
  assert.deepEqual(f.calls, [['toggleLayers'], ['toggleLayers']]);
});

test('browser and system chords on a shortcut key run no shortcut', () => {
  const f = shortcuts();
  for (const modifier of ['metaKey', 'ctrlKey', 'altKey'])
    for (const key of ['f', 'F'])
      f.press(key, new Element(), { [modifier]: true });
  // Ctrl+F is the browser's find, not the layer key.
  assert.deepEqual(f.calls, []);
  f.press('f');
  f.press('Escape', new Element(), { ctrlKey: true });
  assert.deepEqual(f.calls, [['toggleLayers'], ['dismissSearch']]);
});

test('destroy synchronously removes shortcuts and a replacement binds once', () => {
  const f = shortcuts();
  f.controller.destroy();
  f.controller.destroy();
  f.press('f');
  assert.deepEqual(f.calls, []);
  assert.equal(f.documentRef.listeners.get('keydown').size, 0);
  const replacement = bindApplicationShortcuts({
    documentRef: f.documentRef,
    searchInput: f.searchInput,
    actions: { toggleLayers: () => f.calls.push('new') },
  });
  f.press('f');
  assert.deepEqual(f.calls, ['new']);
  replacement.destroy();
});
