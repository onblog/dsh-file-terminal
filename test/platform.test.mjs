// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Cross-platform tests: shell choice, read-only flag fallback, Windows name and alternate-data-stream rules.
 * They need no native module and run on any platform.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { constants } from 'node:fs';
import { assertEntryName, createFileService } from '../lib/files.js';
import { RAW_PREFIX, readFlags, resolveRawTarget } from '../lib/share.js';
import { pickShell } from '../lib/shell.js';

const exists = (available) => (file) => available.includes(file);

test('POSIX: prefer $SHELL and start a login shell', () => {
  assert.deepEqual(pickShell({
    platform: 'linux',
    env: { SHELL: '/bin/zsh' },
    exists: exists(['/bin/zsh', '/bin/bash']),
  }), { file: '/bin/zsh', args: ['-l'] });

  assert.deepEqual(pickShell({ platform: 'darwin', env: {}, exists: exists(['/bin/bash', '/bin/sh']) }), {
    file: '/bin/bash',
    args: ['-l'],
  });

  assert.deepEqual(pickShell({ platform: 'linux', env: {}, exists: exists(['/bin/sh']) }), {
    file: '/bin/sh',
    args: ['-l'],
  });
});

test('An explicit DSH_FILE_TERMINAL_SHELL overrides default discovery', () => {
  assert.deepEqual(pickShell({
    platform: 'darwin',
    env: { SHELL: '/bin/zsh', DSH_FILE_TERMINAL_SHELL: '/opt/homebrew/bin/fish' },
    exists: exists(['/bin/zsh', '/opt/homebrew/bin/fish']),
  }), { file: '/opt/homebrew/bin/fish', args: ['-l'] });
});

test('Windows: prefer COMSPEC and never pass the login flag to cmd', () => {
  const cmd = 'C:\\Windows\\System32\\cmd.exe';
  assert.deepEqual(pickShell({
    platform: 'win32',
    env: { COMSPEC: cmd },
    exists: exists([cmd]),
  }), { file: cmd, args: [] });

  assert.deepEqual(pickShell({ platform: 'win32', env: {}, exists: () => false }), {
    file: 'cmd.exe',
    args: [],
  });
});

test('Windows: Git Bash starts in POSIX login mode', () => {
  const bash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  assert.deepEqual(pickShell({
    platform: 'win32',
    env: { SHELL: bash, COMSPEC: 'C:\\Windows\\System32\\cmd.exe' },
    exists: exists([bash, 'C:\\Windows\\System32\\cmd.exe']),
  }), { file: bash, args: ['-l'] });

  const powershell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  assert.deepEqual(pickShell({
    platform: 'win32',
    env: { DSH_FILE_TERMINAL_SHELL: powershell },
    exists: exists([powershell]),
  }), { file: powershell, args: [] });
});

test('Read-only open flags degrade when POSIX constants are missing', () => {
  assert.equal(readFlags(constants), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  assert.equal(readFlags({ O_RDONLY: 0 }), 0);
  assert.equal(readFlags({ O_RDONLY: 0, O_NONBLOCK: 2048 }), 2048);
});

test('Windows name validation rejects reserved names, illegal characters and trailing dots', () => {
  for (const name of ['a:b.txt', 'CON', 'con.txt', 'LPT1', '*star', 'name.']) {
    assert.throws(() => assertEntryName(name, '名称无效', 'win32'), /Windows/);
  }
  // Trimming spaces leaves a valid name; a trailing dot is not trimmed and is rejected.
  assert.equal(assertEntryName('  notes.txt  ', '名称无效', 'win32'), 'notes.txt');
  // POSIX allows most of these names and must not reject them.
  assert.equal(assertEntryName('a:b.txt', '名称无效', 'linux'), 'a:b.txt');
  assert.equal(assertEntryName('CON', '名称无效', 'darwin'), 'CON');
});

test('The file service rejects alternate data streams and reserved names in Windows mode', async (t) => {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-win-')));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const service = createFileService(base, { platform: 'win32' });

  await assert.rejects(service.mkdir('', 'a:b'), (error) => error.status === 400);
  await assert.rejects(service.upload('', 'CON', Buffer.from('x').toString('base64')), (error) => error.status === 400);
  // After validation, the normal filesystem logic still runs.
  assert.deepEqual(await service.mkdir('', 'docs'), { path: 'docs' });
});

test('Read-only links reject NTFS alternate data streams on Windows', async (t) => {
  const home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-ads-')));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  await fs.writeFile(path.join(home, 'a.txt'), 'hi');

  await assert.rejects(resolveRawTarget(home, `${RAW_PREFIX}/a.txt:secret`, { platform: 'win32' }), /missing/);
  // On POSIX the same name is a legal file name; real-path checks decide (missing here, so ENOENT).
  await assert.rejects(resolveRawTarget(home, `${RAW_PREFIX}/a.txt:secret`, { platform: 'linux' }));
});

test('Shell selection is self-consistent on the current platform', () => {
  const shell = pickShell();
  assert.equal(typeof shell.file, 'string');
  assert.ok(shell.args.every((argument) => typeof argument === 'string'));
  if (process.platform !== 'win32') assert.ok(shell.file.startsWith('/'));
});

test('Windows host: reserved names and alternate data streams are rejected on a real filesystem', { skip: process.platform !== 'win32' && 'Windows only' }, async (t) => {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-realwin-')));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const service = createFileService(base);
  await fs.writeFile(path.join(base, 'a.txt'), 'hi');

  await assert.rejects(service.mkdir('', 'CON'), (error) => error.status === 400);
  await assert.rejects(service.upload('', 'a.txt:b', Buffer.from('x').toString('base64')), (error) => error.status === 400);
  await assert.rejects(resolveRawTarget(base, `${RAW_PREFIX}/a.txt:b`), /missing/);
  // Surrounding spaces are trimmed and the upload lands on a normal file.
  const created = await service.upload('', '  spaced.txt  ', Buffer.from('ok').toString('base64'));
  assert.equal(created.path, 'spaced.txt');
});
