// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/** Host-level contracts for DSH 0.3: route auth policy, shell environment and shared base URL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import plugin, { name } from '../lib/index.js';
import { API_PREFIX } from '../lib/files.js';
import { RAW_PREFIX } from '../lib/share.js';

test('registers DSH 0.3 route policies and resolves the advertised base URL without ctx.root', async (t) => {
  const home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-file-terminal-index-')));
  const routes = [];
  const upgrades = [];
  const disposers = [];
  let envContributor;
  let promptOptions;
  const ctx = {
    effect(callback) {
      const dispose = callback();
      if (typeof dispose === 'function') disposers.push(dispose);
      return dispose;
    },
    inject(names, callback) {
      if (names.includes('shellEnv')) {
        callback({
          effect(register) {
            return register();
          },
          shellEnv: {
            register(contributor) {
              envContributor = contributor;
              return () => {};
            },
          },
        });
      }
      if (names.includes('systemPrompt')) {
        callback({
          effect(register) {
            return register();
          },
          systemPrompt: {
            context(options) {
              promptOptions = options;
              return () => {};
            },
          },
        });
      }
    },
    get(key) {
      return key === 'webApp' ? { getAdvertisedUrl: () => 'https://example.test/' } : undefined;
    },
    webServer: {
      protocol: 'http:',
      getOrigin: () => 'http://127.0.0.1:3080',
      register(route) {
        routes.push(route);
        return () => {};
      },
      registerUpgrade(route) {
        upgrades.push(route);
        return () => {};
      },
    },
    subprocess: {},
  };
  Object.defineProperty(ctx, 'root', {
    get() {
      throw new Error('cannot get property "root" without inject');
    },
  });

  try {
    assert.equal(name, 'dsh-file-terminal');
    assert.deepEqual(plugin.inject, ['webServer', 'subprocess']);
    plugin.apply(ctx, { home });

    const route = (routePath) => routes.find((entry) => entry.path === routePath);
    assert.equal(route(RAW_PREFIX).auth, 'anonymous');
    assert.equal(route(API_PREFIX).auth, 'required');
    assert.equal(route('/dsh-file-terminal').auth, 'anonymous');
    assert.equal(route('/dsh-file-terminal/terminal').auth, 'anonymous');
    assert.equal(route('/dsh-file-terminal/i18n.js').auth, 'anonymous');
    assert.equal(route('/dsh-file-terminal/host-theme.js').auth, 'anonymous');
    assert.equal(routes.filter((entry) => entry.path.startsWith('/dsh-file-terminal/assets/')).every((entry) => entry.auth === 'anonymous'), true);
    assert.equal(upgrades.length, 1);
    assert.equal(upgrades[0].auth, 'required');

    assert.equal(typeof envContributor.resolve, 'function');
    assert.equal(envContributor.resolve({}).DSH_FILE_TERMINAL_BASE_URL, 'https://example.test/');
    assert.match(promptOptions.text, /本地文件链接/);
  } finally {
    for (const dispose of disposers.reverse()) dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
});
