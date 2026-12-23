// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const helper = readFileSync(new URL('../public/host-theme.js', import.meta.url), 'utf8');

function loadHostTheme(values = new Map()) {
  const properties = new Map();
  const pageStyle = {
    setProperty(name, value) { properties.set(name, value); },
    removeProperty(name) { properties.delete(name); },
  };
  const host = {
    document: { body: {} },
    getComputedStyle(element) {
      assert.equal(element, host.document.body);
      return { getPropertyValue: (name) => values.get(name) ?? '' };
    },
  };
  const window = { document: { documentElement: { style: pageStyle } }, parent: host };
  vm.runInNewContext(helper, { window });
  return { window, properties, values };
}

test('host theme tokens are mirrored into the iframe document', () => {
  const values = new Map([
    ['--dsw-alias-bg-base', 'rgb(21, 21, 23)'],
    ['--dsw-specific-sidebar-fill', 'rgb(27, 27, 28)'],
    ['--dsw-alias-border-l2', 'rgba(255, 255, 255, 0.12)'],
    ['--dsw-alias-label-primary', 'rgb(249, 250, 251)'],
    ['--dsw-alias-link', 'rgb(122, 170, 255)'],
  ]);
  const { window, properties } = loadHostTheme(values);

  assert.equal(window.DshHostTheme.sync(), true);
  assert.equal(properties.get('--dsw-alias-bg-base'), 'rgb(21, 21, 23)');
  assert.equal(properties.get('--dsw-specific-sidebar-fill'), 'rgb(27, 27, 28)');
  assert.equal(properties.get('--dsw-alias-link'), 'rgb(122, 170, 255)');
});

test('missing host tokens fall back to page theme values', () => {
  const { window, properties, values } = loadHostTheme(new Map([['--dsw-alias-bg-base', '#fff']]));
  assert.equal(window.DshHostTheme.sync(), true);
  assert.equal(properties.get('--dsw-alias-bg-base'), '#fff');
  assert.equal(properties.has('--dsw-alias-link'), false);

  values.clear();
  assert.equal(window.DshHostTheme.sync(), false);
  assert.equal(properties.has('--dsw-alias-bg-base'), false);
});

test('standalone and inaccessible hosts leave page styles untouched', () => {
  const { window, properties } = loadHostTheme();
  properties.set('--dsw-alias-bg-base', 'keep');
  window.parent = window;
  assert.equal(window.DshHostTheme.sync(), false);
  assert.equal(properties.get('--dsw-alias-bg-base'), 'keep');

  window.parent = {};
  Object.defineProperty(window.parent, 'getComputedStyle', {
    get() { throw new Error('blocked'); },
  });
  assert.equal(window.DshHostTheme.sync(), false);
  assert.equal(properties.get('--dsw-alias-bg-base'), 'keep');
});

test('workbench and terminal colors consume host tokens with standalone fallbacks', () => {
  for (const file of ['../public/index.html', '../public/terminal.html']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /--panel:\s*var\(--dsw-alias-bg-base,\s*var\(--fallback-bg\)\)/);
    assert.match(source, /--text:\s*var\(--dsw-alias-label-primary,\s*var\(--fallback-text\)\)/);
    assert.match(source, /--line:\s*var\(--dsw-alias-border-l2,\s*var\(--fallback-line\)\)/);
    assert.match(source, /DshHostTheme\?\.sync\(\)/);
  }
});
