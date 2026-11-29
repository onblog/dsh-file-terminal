// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Pre-publish consistency check: manifest, locales, detail documents, icon,
 * client registration and repository hygiene. Uses only Node built-ins so it
 * runs in CI and in prepublishOnly without installing anything.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const fail = (message) => problems.push(message);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));

const manifest = JSON.parse(read('package.json'));

for (const file of ['LICENSE', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'AGENTS.md', 'cordis.patch.yml', 'icon.svg']) {
  if (!exists(file)) fail(`missing ${file}`);
}
if (manifest.license !== 'AGPL-3.0-only') fail('license must be AGPL-3.0-only');
if (!/^dsh-/.test(manifest.name)) fail('package name should start with dsh-');
if (!manifest.description) fail('package description is required');

for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
  if (target.includes('*')) continue;
  if (!exists(target.replace(/^\.\//, ''))) fail(`exports["${subpath}"] points at a missing ${target}`);
}

if (manifest.dsh?.manifestVersion !== 1) fail('dsh.manifestVersion must be 1');
if (!manifest.dsh?.bundle?.patch) fail('dsh.bundle.patch is required');
if (manifest.dsh?.client?.platform !== 'web') fail('dsh.client.platform must be web');
if (!manifest.engines?.dsh) fail('engines.dsh is required');
if (manifest.dsh?.engines?.dsh !== manifest.engines?.dsh) fail('dsh.engines.dsh must equal engines.dsh');

const platforms = manifest.dsh?.bundle?.platforms;
for (const platform of ['darwin', 'linux', 'win32']) {
  if (!platforms?.includes(platform)) fail(`dsh.bundle.platforms must include ${platform}`);
}

for (const script of ['preinstall', 'install', 'postinstall']) {
  if (manifest.scripts?.[script]) fail(`install-time script "${script}" is not allowed`);
}
if (manifest.publishConfig?.registry !== 'https://registry.npmjs.org/') fail('publishConfig.registry must be the public npm registry');
if (!manifest.repository?.url?.includes('github.com/onblog/dsh-file-terminal')) fail('repository.url must point at the public repository');

const requiredFiles = ['lib', 'public', 'locale', 'detail', 'icon.svg', 'cordis.patch.yml', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'LICENSE'];
for (const entry of requiredFiles) {
  if (!manifest.files?.includes(entry)) fail(`files[] must include ${entry}`);
}

const patch = read('cordis.patch.yml');
if (!patch.includes(`name: ${manifest.name}`)) fail(`cordis.patch.yml must reference the package name ${manifest.name}`);

const client = read('lib/client.js');
const registration = /id:\s*'([^']+)'/.exec(client)?.[1];
if (registration !== manifest.name) fail(`client module id must equal the package name: expected ${manifest.name}, found ${registration}`);

const localeSource = read('public/i18n.js');
const sandbox = { URLSearchParams, navigator: { languages: [], language: 'en' }, location: { search: '' }, document: undefined };
vm.runInNewContext(localeSource, sandbox);
const dictionaries = sandbox.DshFtI18n?.dictionaries;
if (!dictionaries) fail('public/i18n.js does not export dictionaries');
else {
  const [base, ...others] = Object.keys(dictionaries);
  for (const language of others) {
    const missing = Object.keys(dictionaries[base]).filter((key) => !(key in dictionaries[language]));
    const extra = Object.keys(dictionaries[language]).filter((key) => !(key in dictionaries[base]));
    if (missing.length) fail(`${language} is missing strings: ${missing.join(', ')}`);
    if (extra.length) fail(`${language} has extra strings: ${extra.join(', ')}`);
  }
  const clientKeys = [...client.matchAll(/^\s{8}'([\w.]+)':/gm)].map((match) => match[1]);
  for (const key of clientKeys) {
    if (!(key in dictionaries[base])) fail(`client string ${key} is not defined in the page dictionary`);
  }
}

for (const [language, expected] of [['zh', 'detail/DETAIL.zh.md'], ['en', 'detail/DETAIL.md']]) {
  const file = `locale/${language}.json`;
  if (!exists(file)) {
    fail(`missing ${file}`);
    continue;
  }
  const locale = JSON.parse(read(file));
  if (!locale.meta?.title || !locale.meta?.description) fail(`${file} needs meta.title and meta.description`);
  if (locale.meta?.detail !== expected) fail(`${file} meta.detail must be ${expected}`);
  if (!exists(locale.meta.detail)) fail(`${file} points at a missing detail document`);
}

const icon = read('icon.svg');
if (!icon.startsWith('<svg') || !icon.includes('viewBox')) fail('icon.svg is not a valid SVG');

// Hygiene: no stale placeholders and no native dependency that would need an install-time build.
const forbidden = ['<owner>', 'GPL-3.0-or-later'];
if (manifest.dependencies?.['node-pty']) fail('node-pty must not be a dependency; the terminal uses the host subprocess service');
const scanRoots = ['lib', 'public', 'locale', 'detail', 'test', 'scripts', '.github', 'cordis.patch.yml', 'package.json', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'AGENTS.md'];
const walk = (entry) => {
  if (entry.endsWith('verify.mjs')) return;
  const absolute = path.join(root, entry);
  if (!fs.existsSync(absolute)) return;
  const stat = fs.statSync(absolute);
  if (stat.isDirectory()) {
    for (const child of fs.readdirSync(absolute)) walk(path.join(entry, child));
    return;
  }
  if (!/\.(js|mjs|json|yml|yaml|md|html|css|svg)$/.test(entry)) return;
  const text = fs.readFileSync(absolute, 'utf8');
  for (const needle of forbidden) {
    if (text.includes(needle)) fail(`${entry} contains stale text "${needle}"`);
  }
};
for (const entry of scanRoots) walk(entry);

if (problems.length) {
  console.error(`verify failed (${problems.length}):`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`verify ok: ${manifest.name}@${manifest.version}`);
}
