// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/** Exercise the client module with a fake host loader: registration id, dictionary, sidebar entry and language switching. */
import test from 'node:test';
import assert from 'node:assert/strict';

const registrations = [];
const frames = new Map();

globalThis.window = {
  innerHeight: 900,
  addEventListener() {},
  __ModuleLoader__: { load: (registration) => registrations.push(registration) },
};
globalThis.document = {
  documentElement: { lang: '' },
  head: { appendChild() {} },
  getElementById: (id) => frames.get(id) ?? null,
  createElement: () => ({ id: '', textContent: '' }),
  querySelectorAll: () => [],
};
globalThis.location = { origin: 'http://localhost' };
globalThis.console = console;

await import('../lib/client.js');

const [registration] = registrations;
assert.equal(registration.id, 'dsh-file-terminal');

const jsxRuntime = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const requireStub = (specifier) => (specifier === 'react' ? {
  useRef: () => ({ current: null }),
  useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
} : jsxRuntime);
const module = registration.factory(requireStub);

test('Client declares dependencies on the host locale and slot services', () => {
  assert.deepEqual(module.inject, ['slots', 'locale', 'layout']);
});

test('Registers the locale dictionary, sidebar entry and main panel, and passes the language to pages', () => {
  const registered = [];
  const dictionaries = [];
  const listeners = new Set();
  let active = 'zh';

  const ctx = {
    effect: (fn) => fn(),
    slots: {
      inject: (_name, callback) => {
        callback();
        return () => {};
      },
      register: (options) => {
        registered.push(options);
        return () => {};
      },
    },
    layout: {
      panelInfo: {
        getSnapshot: () => ({ activePanelId: 'dsh-file-terminal' }),
        subscribe: () => () => {},
      },
    },
    locale: {
      getSnapshot: () => ({ active, locales: [{ id: 'zh' }, { id: 'en' }], revision: 0 }),
      register: (ns, messages) => {
        dictionaries.push({ ns, messages });
        return () => {};
      },
      bind: (ns) => (key) => dictionaries[0].messages[active][key],
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };

  module.apply(ctx);

  assert.equal(dictionaries[0].ns, 'dsh-file-terminal');
  assert.deepEqual(Object.keys(dictionaries[0].messages).sort(), ['en', 'zh']);

  const sidebar = registered.find((entry) => entry.name === 'sidebar.panellist');
  assert.equal(sidebar.id, 'dsh-file-terminal');
  assert.equal(sidebar.label, '文件');

  // The keyed main slot only marks the workbench area; the persistent UI lives in the overlay.
  const main = registered.find((entry) => entry.name === 'main');
  assert.equal(main.key, 'dsh-file-terminal');
  assert.equal(main.locale, 'dsh-file-terminal');

  const overlay = registered.find((entry) => entry.name === 'shell.overlay');
  assert.equal(overlay.id, 'dsh-file-terminal-workbench');
  assert.equal(overlay.locale, 'dsh-file-terminal');
  assert.equal(overlay.inject().panelInfo.getSnapshot().activePanelId, 'dsh-file-terminal');

  frames.set('dsh-file-terminal-browser-frame', { id: 'dsh-file-terminal-browser-frame', src: '/dsh-file-terminal?lang=zh' });
  frames.set('dsh-file-terminal-shell-frame', { id: 'dsh-file-terminal-shell-frame', src: '/dsh-file-terminal/terminal?lang=zh' });
  active = 'en';
  for (const listener of listeners) listener();

  assert.equal(frames.get('dsh-file-terminal-browser-frame').src, '/dsh-file-terminal?lang=en');
  assert.equal(frames.get('dsh-file-terminal-shell-frame').src, '/dsh-file-terminal/terminal?lang=en');
  assert.equal(registered.filter((entry) => entry.name === 'sidebar.panellist').at(-1).label, 'Files');
});
