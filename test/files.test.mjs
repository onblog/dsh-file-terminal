// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TEXT_LIMIT, createFileService } from '../lib/files.js';
import { RAW_PREFIX, assertShareable, normalizeBaseUrl, resolveRawTarget, shareUrl } from '../lib/share.js';

async function makeHome(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-'));
  const home = path.join(base, 'home');
  await fs.mkdir(home);
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  return { base, home, service: createFileService(home) };
}

async function rejectsWith(promise, status) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status);
    return true;
  });
}

test('tree returns entries and relative paths under the home directory', async (t) => {
  const { home, service } = await makeHome(t);
  await fs.mkdir(path.join(home, 'docs'));
  await fs.writeFile(path.join(home, 'readme.md'), 'hello');

  const root = await service.tree('');
  assert.equal(root.path, '');
  assert.deepEqual(root.entries.map((entry) => entry.name), ['docs', 'readme.md']);
  assert.equal(root.entries[0].isDir, true);
  assert.equal(root.entries[1].size, 5);
});

test('Folder sizes sum regular files recursively and skip symlinks', async (t) => {
  const { base, home, service } = await makeHome(t);
  await fs.mkdir(path.join(home, 'a', 'b'), { recursive: true });
  await fs.writeFile(path.join(home, 'one.txt'), 'abc');
  await fs.writeFile(path.join(home, 'a', 'two.txt'), '12345');
  await fs.writeFile(path.join(home, 'a', 'b', 'three.txt'), '1234567');
  const outside = path.join(base, 'outside');
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'secret.bin'), Buffer.alloc(99));
  await fs.symlink(outside, path.join(home, 'link'));

  const sizes = await service.sizes(['', 'a', 'a/b', 'missing']);
  assert.deepEqual(sizes[''], { bytes: 15, complete: true });
  assert.deepEqual(sizes.a, { bytes: 12, complete: true });
  assert.deepEqual(sizes['a/b'], { bytes: 7, complete: true });
  assert.equal(sizes.missing.complete, false);

  // A mutation invalidates the cached folder size.
  await service.upload('a', 'four.txt', Buffer.from('1234').toString('base64'));
  assert.deepEqual((await service.sizes(['a'])).a, { bytes: 16, complete: true });

  // A legal folder named like an object prototype key must stay a normal key.
  await fs.mkdir(path.join(home, '__proto__'));
  await fs.writeFile(path.join(home, '__proto__', 'x.txt'), 'xy');
  const prototype = await service.sizes(['__proto__']);
  assert.equal(Object.prototype.hasOwnProperty.call(prototype, '__proto__'), true);
  assert.deepEqual(prototype.__proto__, { bytes: 2, complete: true });
});

test('Reads and writes honor the mtime baseline and refuse to overwrite external changes', async (t) => {
  const { home, service } = await makeHome(t);
  const file = path.join(home, 'note.txt');
  await fs.writeFile(file, 'v1');

  const loaded = await service.read('note.txt');
  const saved = await service.write('note.txt', 'v2', loaded.mtimeMs);
  assert.equal(await fs.readFile(file, 'utf8'), 'v2');
  assert.ok(saved.mtimeMs >= loaded.mtimeMs);

  await assert.rejects(service.write('note.txt', 'v3', loaded.mtimeMs), (error) => {
    assert.equal(error.status, 409);
    return true;
  });
});

test('Oversized and NUL-containing files never reach the editor', async (t) => {
  const { home, service } = await makeHome(t);
  await fs.writeFile(path.join(home, 'big.txt'), Buffer.alloc(TEXT_LIMIT + 1, 0x61));
  await fs.writeFile(path.join(home, 'binary.bin'), Buffer.from([0x00, 0x01]));

  await rejectsWith(service.read('big.txt'), 413);
  await rejectsWith(service.read('binary.bin'), 415);
});

test('Rejects traversal and symlinks pointing outside the home directory', async (t) => {
  const { base, home, service } = await makeHome(t);
  const outside = path.join(base, 'outside');
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
  await fs.symlink(outside, path.join(home, 'escape'));

  await rejectsWith(service.tree('../'), 403);
  await rejectsWith(service.read('../outside/secret.txt'), 403);
  await rejectsWith(service.read('escape/secret.txt'), 403);
});

test('Create, rename and delete boundaries', async (t) => {
  const { service } = await makeHome(t);
  assert.deepEqual(await service.mkdir('', 'work'), { path: 'work' });
  await rejectsWith(service.mkdir('', 'work'), 409);
  await rejectsWith(service.mkdir('', '../evil'), 400);

  assert.deepEqual(await service.rename('work', 'docs'), { path: 'docs' });
  await rejectsWith(service.rename('docs', '.'), 400);

  await service.remove('docs');
  await rejectsWith(service.tree('docs'), 404);
});

test('Upload validates base64, size and overwrite rules', async (t) => {
  const { home, service } = await makeHome(t);
  const data = Buffer.from('hello').toString('base64');
  assert.deepEqual(await service.upload('', 'a.txt', data), { path: 'a.txt', size: 5 });
  assert.equal(await fs.readFile(path.join(home, 'a.txt'), 'utf8'), 'hello');

  await rejectsWith(service.upload('', 'a.txt', data), 409);
  await rejectsWith(service.upload('', 'b.txt', 'not base64!'), 400);
  await rejectsWith(service.upload('', '../c.txt', data), 400);
});

test('Share rules only allow ordinary files inside the home directory', async (t) => {
  const { home, service } = await makeHome(t);
  await fs.mkdir(path.join(home, 'reports'));
  await fs.writeFile(path.join(home, 'reports', 'q1.pdf'), 'pdf');
  await fs.writeFile(path.join(home, '.env'), 'TOKEN=1');
  await fs.writeFile(path.join(home, 'id_rsa'), 'key');
  await fs.writeFile(path.join(home, 'app.pem'), 'key');

  const url = await shareUrl(home, path.join(home, 'reports', 'q1.pdf'), 'https://example.com');
  assert.equal(url, `${normalizeBaseUrl('https://example.com')}${RAW_PREFIX.slice(1)}/reports/q1.pdf`);

  for (const name of ['.env', 'id_rsa', 'app.pem']) {
    assert.throws(() => assertShareable(service.home, path.join(home, name)), /敏感路径/);
  }
  await assert.rejects(shareUrl(home, path.join(home, '.env'), 'https://example.com'), /敏感路径/);
});

test('Read-only links reject encoded bypasses and escaping paths', async (t) => {
  const { home } = await makeHome(t);
  await fs.mkdir(path.join(home, 'docs'));
  await fs.writeFile(path.join(home, 'docs', 'a.md'), 'hi');

  const target = await resolveRawTarget(home, `${RAW_PREFIX}/docs/a.md`);
  assert.equal(target.name, 'a.md');

  for (const requestPath of [
    `${RAW_PREFIX}/../etc/passwd`,
    `${RAW_PREFIX}/%2e%2e/%2e%2e/etc/passwd`,
    `${RAW_PREFIX}/docs%2Fa.md`,
    `${RAW_PREFIX}/.env`,
    `${RAW_PREFIX}/`,
  ]) {
    await assert.rejects(resolveRawTarget(home, requestPath), /missing|敏感路径/);
  }
});

test('The instance URL must be an HTTP(S) URL without credentials or query parameters', () => {
  assert.equal(normalizeBaseUrl('https://example.com'), 'https://example.com/');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:8081/'), 'http://127.0.0.1:8081/');
  assert.throws(() => normalizeBaseUrl('ftp://example.com'), /HTTP/);
  assert.throws(() => normalizeBaseUrl('https://user:pass@example.com'), /HTTP/);
  assert.throws(() => normalizeBaseUrl('https://example.com/?a=1'), /HTTP/);
});
