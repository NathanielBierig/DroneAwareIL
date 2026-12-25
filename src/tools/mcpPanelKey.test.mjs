import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { sharedPanelKey } from '../../server/mcp/panelKey.js';
import { createLocalMcpServer } from '../../server/mcp/server.js';

const PANEL_KEY_MODULE = new URL(
  '../../server/mcp/panelKey.js',
  import.meta.url,
).href;

function tempKeyFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-panel-key-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'state', 'mcp-panel-key');
}

const readPage = async (server) => {
  const page = await server.handle({
    jsonrpc: '2.0',
    id: 1,
    method: 'resources/read',
    params: { uri: 'ui://gods-eye-view/globe' },
  });
  return page.result.contents[0].text.match(/"panelKey":"([^"]+)"/)[1];
};
const panelRequest = (server, key) =>
  server.handle({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: {
      name: 'panel_request',
      arguments: { key, path: '/panel/index.html' },
    },
  });
const serverWith = (panelKey) =>
  createLocalMcpServer({
    apiBase: 'http://127.0.0.1:5000',
    fetchImpl: async () => new Response('ok'),
    ...(panelKey ? { panelKey } : {}),
  });

test('a panel page from one server process is refused by another without a shared key (#927)', async () => {
  const pageServer = serverWith();
  const requestServer = serverWith();
  const key = await readPage(pageServer);
  const refused = await panelRequest(requestServer, key);
  assert.equal(refused.result.isError, true);
  assert.match(
    refused.result.content[0].text,
    /Only the God's Eye View panel may make this request/,
  );
});

test('servers sharing the install key accept each other’s panel page', async (t) => {
  const file = tempKeyFile(t);
  const pageServer = serverWith(sharedPanelKey({ file }));
  const requestServer = serverWith(sharedPanelKey({ file }));
  const key = await readPage(pageServer);
  const opened = await panelRequest(requestServer, key);
  assert.equal(opened.result.isError, false);
});

test('the shared key is created once, kept, and private to the user', (t) => {
  const file = tempKeyFile(t);
  const first = sharedPanelKey({ file });
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(sharedPanelKey({ file }), first);
  assert.equal(fs.readFileSync(file, 'utf8').trim(), first);
  if (process.platform !== 'win32')
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  // No staging files are left beside it.
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['mcp-panel-key']);
});

test('a malformed key file is replaced', (t) => {
  const file = tempKeyFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'not a key\n');
  const key = sharedPanelKey({ file });
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(sharedPanelKey({ file }), key);
});

test('when the key cannot be stored, the process uses a key of its own', (t) => {
  const file = tempKeyFile(t);
  // A file where the directory should be makes every write fail.
  fs.writeFileSync(path.dirname(path.dirname(file)) + '/state', 'blocker');
  const logged = [];
  const a = sharedPanelKey({ file, log: (line) => logged.push(line) });
  const b = sharedPanelKey({ file, log: (line) => logged.push(line) });
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  assert.equal(logged.length, 2);
  assert.match(logged[0], /panel key not shared/);
});

test('processes starting at the same moment agree on one key', async (t) => {
  const file = tempKeyFile(t);
  const script =
    `const { sharedPanelKey } = await import(${JSON.stringify(PANEL_KEY_MODULE)});` +
    `process.stdout.write(sharedPanelKey({ file: ${JSON.stringify(file)} }));`;
  const run = () =>
    new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ['--input-type=module', '-e', script],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      );
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve(out) : reject(new Error(`exit ${code}`)),
      );
    });
  const keys = await Promise.all(Array.from({ length: 8 }, run));
  assert.equal(new Set(keys).size, 1);
  assert.equal(fs.readFileSync(file, 'utf8').trim(), keys[0]);
});

test('concurrent malformed-file repairs return the same persisted key', async (t) => {
  const file = tempKeyFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'not a key\n');
  const script = `
    import fs from 'node:fs';
    const { sharedPanelKey } = await import(${JSON.stringify(PANEL_KEY_MODULE)});
    const [file, marker, other] = process.argv.slice(1);
    const original = fs.readFileSync;
    let reads = 0;
    fs.readFileSync = function (target, ...args) {
      const text = original.call(this, target, ...args);
      if (target === file && ++reads === 2) {
        // Both processes capture the actual malformed contents before either
        // can replace them. The old unchecked rename returns two different keys.
        fs.writeFileSync(marker, 'ready');
        const deadline = Date.now() + 5000;
        while (!fs.existsSync(other)) {
          if (Date.now() >= deadline) throw new Error('repair barrier timed out');
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
        }
      }
      return text;
    };
    process.stdout.write(sharedPanelKey({ file }));
  `;
  const run = (index) =>
    new Promise((resolve, reject) => {
      const marker = (id) => path.join(path.dirname(file), `ready-${id}`);
      const child = spawn(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          script,
          file,
          marker(index),
          marker(1 - index),
        ],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      );
      t.after(() => child.kill());
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve(out) : reject(new Error(`exit ${code}`)),
      );
    });
  const keys = await Promise.all([run(0), run(1)]);
  assert.equal(new Set(keys).size, 1);
  assert.equal(fs.readFileSync(file, 'utf8').trim(), keys[0]);
  assert.equal(fs.existsSync(`${file}.repair-lock`), false);
  assert.equal(
    fs.readdirSync(path.dirname(file)).some((name) => name.endsWith('.tmp')),
    false,
  );
});

test('an unavailable repair lock falls back without hanging or removing its owner’s lock', (t) => {
  const file = tempKeyFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'not a key\n');
  fs.writeFileSync(`${file}.repair-lock`, 'held');
  const logged = [];
  const key = sharedPanelKey({ file, log: (line) => logged.push(line) });
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  assert.match(logged[0], /ETIMEDOUT/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'not a key\n');
  assert.equal(fs.readFileSync(`${file}.repair-lock`, 'utf8'), 'held');
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), [
    'mcp-panel-key',
    'mcp-panel-key.repair-lock',
  ]);
});

const BUSY_CODES = ['EPERM', 'EACCES', 'EBUSY'];
const VALID_KEY = 'w'.repeat(43);

/** Make `fs[method]` fail with `code` while `fails(args, n)` says so, where n
 * is the number this failure would have. Returns the count of failures. */
function injectFailure(t, method, code, fails) {
  const original = fs[method];
  let calls = 0;
  t.mock.method(fs, method, function (...args) {
    if (fails(args, calls + 1)) {
      calls += 1;
      throw Object.assign(new Error(`${code}: injected`), { code });
    }
    return original.apply(this, args);
  });
  return () => calls;
}

function malformedKeyFile(t) {
  const file = tempKeyFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'not a key\n');
  return { file, lock: `${file}.repair-lock` };
}

for (const code of BUSY_CODES) {
  test(`repair retries a lock refused with ${code} while its owner deletes it`, (t) => {
    const { file, lock } = malformedKeyFile(t);
    const logged = [];
    const failures = injectFailure(
      t,
      'openSync',
      code,
      ([target], call) => target === lock && call <= 3,
    );
    const key = sharedPanelKey({ file, log: (line) => logged.push(line) });
    assert.equal(failures(), 3);
    assert.equal(fs.readFileSync(file, 'utf8').trim(), key);
    assert.deepEqual(logged, []);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['mcp-panel-key']);
  });

  test(`a repair whose lock is refused with ${code} takes the key the other process published`, (t) => {
    const { file, lock } = malformedKeyFile(t);
    injectFailure(t, 'openSync', code, ([target]) => {
      if (target !== lock) return false;
      fs.writeFileSync(file, `${VALID_KEY}\n`);
      return true;
    });
    assert.equal(sharedPanelKey({ file }), VALID_KEY);
  });

  test(`repair retries a rename refused with ${code} while another process reads`, (t) => {
    const { file } = malformedKeyFile(t);
    const logged = [];
    const failures = injectFailure(
      t,
      'renameSync',
      code,
      ([, target], call) => target === file && call <= 3,
    );
    const key = sharedPanelKey({ file, log: (line) => logged.push(line) });
    assert.equal(failures(), 3);
    assert.equal(fs.readFileSync(file, 'utf8').trim(), key);
    assert.deepEqual(logged, []);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['mcp-panel-key']);
  });

  test(`a waiting repair survives ${code} from reading the key being replaced`, (t) => {
    const { file, lock } = malformedKeyFile(t);
    fs.writeFileSync(lock, 'held');
    let waiting = false;
    const openSync = fs.openSync;
    t.mock.method(fs, 'openSync', function (target, ...args) {
      if (target === lock && !waiting) {
        // The owner publishes its key now; the first read of it is refused.
        waiting = true;
        fs.writeFileSync(file, `${VALID_KEY}\n`);
      }
      return openSync.call(this, target, ...args);
    });
    const failures = injectFailure(
      t,
      'readFileSync',
      code,
      ([target], call) => waiting && target === file && call <= 1,
    );
    assert.equal(sharedPanelKey({ file }), VALID_KEY);
    assert.equal(failures(), 1);
  });

  test(`a lasting ${code} on the rename is reported and falls back in about two seconds`, (t) => {
    const { file } = malformedKeyFile(t);
    injectFailure(t, 'renameSync', code, () => true);
    const logged = [];
    const started = Date.now();
    const key = sharedPanelKey({ file, log: (line) => logged.push(line) });
    assert.ok(Date.now() - started < 10_000, 'the retry is bounded');
    assert.match(key, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(logged.length, 1);
    assert.match(logged[0], new RegExp(`not shared \\(${code}\\)`));
    assert.equal(fs.readFileSync(file, 'utf8'), 'not a key\n');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['mcp-panel-key']);
  });
}

test('a lasting EPERM on the repair lock is reported as itself, not as a timeout', (t) => {
  const { file, lock } = malformedKeyFile(t);
  injectFailure(t, 'openSync', 'EPERM', ([target]) => target === lock);
  const logged = [];
  sharedPanelKey({ file, log: (line) => logged.push(line) });
  assert.equal(logged.length, 1);
  assert.match(logged[0], /not shared \(EPERM\)/);
});

test('an error that is not a busy file is not retried', (t) => {
  const { file } = malformedKeyFile(t);
  const failures = injectFailure(t, 'renameSync', 'ENOSPC', () => true);
  const logged = [];
  sharedPanelKey({ file, log: (line) => logged.push(line) });
  assert.equal(failures(), 1);
  assert.match(logged[0], /ENOSPC/);
});

test('failing to delete the lock keeps the key another process published', (t) => {
  const { file, lock } = malformedKeyFile(t);
  const openSync = fs.openSync;
  t.mock.method(fs, 'openSync', function (target, ...args) {
    // The other repair finishes just before this one takes the lock.
    if (target === lock) fs.writeFileSync(file, `${VALID_KEY}\n`);
    return openSync.call(this, target, ...args);
  });
  injectFailure(t, 'rmSync', 'EPERM', ([target]) => target === lock);
  const logged = [];
  const key = sharedPanelKey({ file, log: (line) => logged.push(line) });
  t.mock.restoreAll();
  assert.equal(key, VALID_KEY);
  assert.deepEqual(logged, ['panel key repair lock not removed (EPERM)']);
});
