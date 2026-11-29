# dsh-file-terminal development notes

## Scope

- `dsh-file-terminal` is a general-purpose file manager and terminal bundle for DeepSeek Harness. It installs and uninstalls as one bundle.
- Keep it business-neutral: no product-specific workflows, no private hostnames, no credentials.
- Use only public host extension points: `webServer.register` / `registerUpgrade`, `connection.requestRejection`, `slots`, `shellEnv`, `systemPrompt` and `subprocess`. Do not establish implicit dependencies on other plugins through slots, events, globals or shared files.

## Code conventions

- ESM only. Use Node built-ins and the dependencies declared in `package.json`; do not add build tooling for development only.
- Write code comments in English. Identifiers, routes and config keys are English. User-facing strings come from `public/i18n.js` or the client `MESSAGES` dictionary and must exist in both Chinese and English.
- Every file path must pass through `locate()` / `assertShareable()`. Never relax traversal, symlink or sensitive-file rules to make a scenario work.
- New HTTP endpoints return JSON and reuse `FileError` status codes. Do not add unauthenticated write endpoints.
- New source files start with `SPDX-License-Identifier: AGPL-3.0-only` and `Copyright (C) 2026 Martin`.

## Platforms

- `package.json` declares `dsh.bundle.platforms: ["darwin", "linux", "win32"]` and `engines.dsh: ">=0.2.0-rc.2 <0.3.0"`. Keep all three platforms usable; do not narrow the declaration for convenience.
- Keep platform differences in injectable pure functions: shell choice in `lib/shell.js`, file-name rules in `lib/files.js`, open flags in `lib/share.js`. Do not scatter `process.platform === ...` through business logic.
- Do not add POSIX-only capabilities without a fallback (`O_NOFOLLOW`, `O_NONBLOCK`, the `-l` login flag). Keep rejecting Windows reserved device names and NTFS alternate data streams.
- The terminal runs on the host `subprocess` service. Do not reintroduce a native dependency that requires an install-time build.
- The workbench is mounted in the always-present `shell.overlay` slot, with a measuring placeholder in the keyed `main` slot. Keep it there: the host unmounts `main` on every sidebar switch, which would destroy both iframes and the terminal session.
- Archive extraction must keep `safeEntrySegments()`, `ARCHIVE_LIMITS` and failure cleanup. Never remove traversal or link-entry checks to support a particular archive.

## Metadata and licensing

- The package name `dsh-file-terminal` appears in three places that must stay in sync: `package.json` `name`, the `id` in `lib/client.js` (`__ModuleLoader__.load`), and the plugin row `name` in `cordis.patch.yml`.
- Keep `locale/*.json`, `detail/`, `icon.svg` and the `dsh` metadata in `package.json` consistent. Real repository URLs only — no placeholder owner names.
- The project is `AGPL-3.0-only` with a separate commercial option. Do not add dependencies whose licenses are incompatible with the AGPL.

## Verification

- Before committing, run `npm run check` (unit tests plus manifest/locale/detail/icon checks) on the current platform, and `npm pack --dry-run` to inspect the published file list.
- Platform branches are covered by injected parameters in `test/platform.test.mjs`; Windows-only cases skip elsewhere. Run CI on all three platforms before a release.
- For changes that touch routing, environment variables, the client module id or page protocol, update `README.md`, `README.zh-CN.md`, `public/*.html` and `lib/client.js` together.
- For terminal or rendering changes, manually verify the sidebar entry, file browsing, saving, the terminal connection and a share link at least once.
