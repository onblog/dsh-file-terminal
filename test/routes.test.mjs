// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Route-level tests: run the file API on a real HTTP server without loading the terminal transport.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { createApiHandler } from '../lib/api.js';
import { createFileService } from '../lib/files.js';

async function start(t) {
  const home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-routes-')));
  await fs.writeFile(path.join(home, 'note.txt'), 'hello');
  await fs.mkdir(path.join(home, 'docs'));
  const server = http.createServer(createApiHandler({
    service: createFileService(home),
    baseUrlFor: (req) => `http://${req.headers.host}/`,
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(home, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = async (method, url, payload) => {
    const response = await fetch(origin + url, method === 'GET'
      ? undefined
      : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    return { status: response.status, body: await response.text() };
  };
  return {
    home,
    get: (url) => request('GET', url),
    post: (url, payload) => request('POST', url, payload),
    raw: (url) => fetch(origin + url),
  };
}

test('GET endpoints return the home path, directory tree, text and links', async (t) => {
  const { home, get } = await start(t);

  assert.equal(JSON.parse((await get('/dsh-file-terminal/api/home')).body).home, home);

  const tree = JSON.parse((await get('/dsh-file-terminal/api/tree?path=docs')).body);
  assert.equal(tree.path, 'docs');
  assert.deepEqual(tree.entries, []);

  const read = JSON.parse((await get('/dsh-file-terminal/api/read?path=note.txt')).body);
  assert.equal(read.content, 'hello');
  assert.equal(typeof read.mtimeMs, 'number');

  const link = JSON.parse((await get('/dsh-file-terminal/api/link?path=note.txt')).body);
  assert.match(link.url, /^http:\/\/127\.0\.0\.1:\d+\/dsh-file-terminal\/raw\/note\.txt$/);
});

test('POST endpoints create, save, rename, upload and delete', async (t) => {
  const { home, get, post } = await start(t);

  assert.equal((await post('/dsh-file-terminal/api/mkdir', { path: '', name: 'work' })).status, 201);
  assert.equal((await post('/dsh-file-terminal/api/mkdir', { path: '', name: 'work' })).status, 409);

  const loaded = JSON.parse((await get('/dsh-file-terminal/api/read?path=note.txt')).body);
  const saved = await post('/dsh-file-terminal/api/write', { path: 'note.txt', content: 'updated', expectedMtime: loaded.mtimeMs });
  assert.equal(saved.status, 200);
  assert.equal(await fs.readFile(path.join(home, 'note.txt'), 'utf8'), 'updated');

  // Refuse to overwrite when the mtime no longer matches
  assert.equal((await post('/dsh-file-terminal/api/write', { path: 'note.txt', content: 'stale', expectedMtime: loaded.mtimeMs })).status, 409);

  assert.equal((await post('/dsh-file-terminal/api/rename', { path: 'work', name: 'done' })).status, 200);
  assert.equal((await fs.stat(path.join(home, 'done'))).isDirectory(), true);

  const uploaded = await post('/dsh-file-terminal/api/upload', { path: '', name: 'data.bin', data: Buffer.from('abc').toString('base64') });
  assert.equal(uploaded.status, 201);
  assert.equal((await post('/dsh-file-terminal/api/upload', { path: '', name: 'data.bin', data: 'abc' })).status, 400);

  assert.equal((await post('/dsh-file-terminal/api/remove', { path: 'done' })).status, 200);
  await assert.rejects(fs.stat(path.join(home, 'done')));
});

test('Size endpoints report recursive folder bytes', async (t) => {
  const { home, post } = await start(t);
  await fs.mkdir(path.join(home, 'docs', 'nested'), { recursive: true });
  await fs.writeFile(path.join(home, 'docs', 'a.txt'), 'abc');
  await fs.writeFile(path.join(home, 'docs', 'nested', 'b.txt'), '12345');

  const response = await post('/dsh-file-terminal/api/sizes', { paths: ['', 'docs', 'docs/nested', 'note.txt'] });
  assert.equal(response.status, 200);
  const { sizes } = JSON.parse(response.body);
  assert.deepEqual(sizes[''], { bytes: 13, complete: true });
  assert.deepEqual(sizes.docs, { bytes: 8, complete: true });
  assert.deepEqual(sizes['docs/nested'], { bytes: 5, complete: true });
  assert.deepEqual(sizes['note.txt'], { bytes: 5, complete: true });

  assert.equal((await post('/dsh-file-terminal/api/sizes', { paths: 'docs' })).status, 400);
});

test('Unknown endpoints, escaping paths and malformed bodies are rejected', async (t) => {
  const { get, post } = await start(t);

  assert.equal((await get('/dsh-file-terminal/api/nope')).status, 404);
  assert.equal((await get('/dsh-file-terminal/api/read?path=../etc/passwd')).status, 403);
  assert.equal((await get('/dsh-file-terminal/api/tree?path=missing')).status, 404);
  assert.equal((await post('/dsh-file-terminal/api/mkdir', { path: '', name: '../escape' })).status, 400);
  assert.equal((await get('/dsh-file-terminal/api/write')).status, 404);
});

test('Image preview returns the original bytes and correct type', async (t) => {
  const { home, raw } = await start(t);
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
  await fs.writeFile(path.join(home, 'pic.png'), bytes);

  const response = await raw('/dsh-file-terminal/api/preview?path=pic.png');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);

  assert.equal((await raw('/dsh-file-terminal/api/preview?path=../secret.png')).status, 404);
  assert.equal((await raw('/dsh-file-terminal/api/preview?path=missing.png')).status, 404);
});

test('The extract endpoint creates a sibling folder and handles conflicts', async (t) => {
  const { home, post } = await start(t);
  const zip = new AdmZip();
  zip.addFile('readme.md', Buffer.from('zipped'));
  await zip.writeZipPromise(path.join(home, 'bundle.zip'));

  const extracted = await post('/dsh-file-terminal/api/extract', { path: 'bundle.zip' });
  assert.equal(extracted.status, 201);
  const body = JSON.parse(extracted.body);
  assert.equal(body.path, 'bundle');
  assert.ok(body.entries >= 1);
  assert.equal(await fs.readFile(path.join(home, 'bundle', 'readme.md'), 'utf8'), 'zipped');

  assert.equal((await post('/dsh-file-terminal/api/extract', { path: 'bundle.zip' })).status, 409);

  await fs.writeFile(path.join(home, 'a.rar'), 'x');
  assert.equal((await post('/dsh-file-terminal/api/extract', { path: 'a.rar' })).status, 415);
});
