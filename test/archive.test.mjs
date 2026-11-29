// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/** Extraction: format detection, zip/tar/gz output, escaping entries and target conflicts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import * as tar from 'tar';
import { archiveStem, archiveType, safeEntrySegments } from '../lib/archive.js';
import { createFileService } from '../lib/files.js';

async function makeHome(t) {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-zip-')));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  return { base, service: createFileService(base) };
}

test('Recognizes archive formats and derives the target name', () => {
  assert.equal(archiveType('a.zip'), 'zip');
  assert.equal(archiveType('a.TAR'), 'tar');
  assert.equal(archiveType('a.tar.gz'), 'tar');
  assert.equal(archiveType('a.tgz'), 'tar');
  assert.equal(archiveType('a.gz'), 'gzip');
  assert.equal(archiveType('a.rar'), undefined);
  assert.equal(archiveStem('a.tar.gz'), 'a');
  assert.equal(archiveStem('a.zip'), 'a');
  assert.equal(archiveStem('.zip'), 'archive');
});

test('Extracts zip into a sibling folder', async (t) => {
  const { base, service } = await makeHome(t);
  const zip = new AdmZip();
  zip.addFile('readme.md', Buffer.from('hello'));
  zip.addFile('nested/data.txt', Buffer.from('nested'));
  await zip.writeZipPromise(path.join(base, 'bundle.zip'));

  const result = await service.extract('bundle.zip');
  assert.equal(result.path, 'bundle');
  assert.equal(await fs.readFile(path.join(base, 'bundle', 'readme.md'), 'utf8'), 'hello');
  assert.equal(await fs.readFile(path.join(base, 'bundle', 'nested', 'data.txt'), 'utf8'), 'nested');

  // An existing target is not overwritten
  await assert.rejects(service.extract('bundle.zip'), (error) => error.status === 409);
});

test('Rejects absolute and escaping entry paths', () => {
  assert.deepEqual(safeEntrySegments('docs/a.txt'), ['docs', 'a.txt']);
  for (const name of ['../escape.txt', '/etc/passwd', 'a/../../b.txt', 'a\\..\\b.txt', './', '\\0bad']) {
    assert.throws(() => safeEntrySegments(name), /非法路径|越界路径/);
  }
});

test('Extracts tar while preserving directory structure', async (t) => {
  const { base, service } = await makeHome(t);
  const source = path.join(base, 'src');
  await fs.mkdir(path.join(source, 'docs'), { recursive: true });
  await fs.writeFile(path.join(source, 'docs', 'a.md'), 'tar-content');
  await tar.create({ file: path.join(base, 'pack.tar'), cwd: source }, ['docs']);

  await service.extract('pack.tar');
  assert.equal(await fs.readFile(path.join(base, 'pack', 'docs', 'a.md'), 'utf8'), 'tar-content');
});

test('Extracts tar.gz and single-file gz', async (t) => {
  const { base, service } = await makeHome(t);
  const source = path.join(base, 'src');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'note.txt'), 'gzip-content');
  await tar.create({ file: path.join(base, 'pack.tgz'), cwd: source, gzip: true }, ['note.txt']);
  await fs.writeFile(path.join(base, 'single.txt.gz'), zlib.gzipSync('single-content'));

  await service.extract('pack.tgz');
  assert.equal(await fs.readFile(path.join(base, 'pack', 'note.txt'), 'utf8'), 'gzip-content');

  const single = await service.extract('single.txt.gz');
  assert.equal(single.directory, false);
  assert.equal(await fs.readFile(path.join(base, 'single.txt'), 'utf8'), 'single-content');
});

test('Returns 415 for unsupported archive formats', async (t) => {
  const { base, service } = await makeHome(t);
  await fs.writeFile(path.join(base, 'a.rar'), 'not really rar');
  await assert.rejects(service.extract('a.rar'), (error) => error.status === 415);
});
