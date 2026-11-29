// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/** Page language: ?lang wins, unknown values fall back to English, errors localize by status code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const source = fs.readFileSync(fileURLToPath(new URL('../public/i18n.js', import.meta.url)), 'utf8');

function load({ search = '', languages = [], language = 'en-US' } = {}) {
  const sandbox = { URLSearchParams, navigator: { languages, language }, location: { search }, document: undefined };
  vm.runInNewContext(source, sandbox);
  return sandbox.DshFtI18n;
}

test('Language comes from ?lang; unknown languages fall back to English', () => {
  assert.equal(load({ search: '?lang=zh' }).lang, 'zh');
  assert.equal(load({ search: '?lang=zh-CN' }).lang, 'zh');
  assert.equal(load({ search: '?lang=en' }).lang, 'en');
  assert.equal(load({ search: '?lang=fr' }).lang, 'en');
});

test('Without a parameter it follows the browser language', () => {
  assert.equal(load({ languages: ['zh-CN', 'en'], language: 'zh-CN' }).lang, 'zh');
  assert.equal(load({ languages: ['en-GB'], language: 'en-GB' }).lang, 'en');
});

test('Strings resolve per language and substitute placeholders', () => {
  const zh = load({ search: '?lang=zh' });
  const en = load({ search: '?lang=en' });
  assert.equal(zh.t('app.heading'), '文件');
  assert.equal(en.t('app.heading'), 'Files');
  assert.equal(en.t('count.projects', { count: 3 }), '3 items');
  assert.equal(zh.t('count.projects', { count: 3 }), '3 个项目');
  assert.equal(en.t('missing.key'), 'missing.key');
});

test('Errors keep the server message in Chinese and use the status code in English', () => {
  const zh = load({ search: '?lang=zh' });
  const en = load({ search: '?lang=en' });
  assert.equal(zh.localizeError(403, '只能访问用户目录及其子目录'), '只能访问用户目录及其子目录');
  assert.equal(en.localizeError(403, '只能访问用户目录及其子目录'), 'Path is outside the allowed directory');
  assert.equal(en.localizeError(500, 'oops'), 'Operation failed');
});
