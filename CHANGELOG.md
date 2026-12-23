# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [1.2.5] - 2026-12-23

### Changed

- Use the active DSH theme tokens for the workbench and terminal background, sidebars, borders, text and terminal surface. A same-origin bridge mirrors Host tokens into both iframe pages and follows theme or token-override changes; standalone mode keeps its fallbacks.
- Follow the Host's resolved color scheme in the iframes instead of OR-ing the OS preference, so a Host light theme stays light when the OS is dark.

## [1.2.4] - 2026-12-19

### Fixed

- Support DeepSeek Harness `^0.3.0-rc.4`: declare route auth policies directly on WebServer registrations (`required` for the file API and terminal WebSocket, `anonymous` for pages, assets and read-only share links) instead of calling the removed `connection.requestRejection`.
- Resolve the advertised public URL through `ctx.get('webApp')` instead of the removed `ctx.root`, restoring the share CLI shell environment.

### Changed

- Require DSH `^0.3.0-rc.4` in `engines.dsh` and `dsh.engines.dsh`.

## [1.2.3] - 2026-12-12

### Fixed

- Mobile drawer layout now leaves the host's 48 px top strip uncovered so its native sidebar button stays visible above the page. The workbench starts at the main panel's content box, and the custom mobile opener is removed; desktop is unchanged.

## [1.2.2] - 2026-12-12

### Fixed

- Add the missing `viewBox` to the mobile sidebar glyph so it renders as the full panel icon instead of a clipped shape; match the host's icon weight.

## [1.2.1] - 2026-12-12

### Fixed

- Restore the sidebar opener on mobile: the persistent workbench overlay covered the frame's leading control, so the file page now renders a mobile-only opener that calls the host layout toggle. It stays hidden on desktop.

## [1.2.0] - 2026-12-10

### Added

- A star button in the file page header opens a compact prompt inviting users to star the GitHub repository; confirming opens the project page in a new tab.

## [1.1.1] - 2026-12-09

### Fixed

- The sidebar entry now follows the host panel icon size (16 px wide, 18 px collapsed) instead of a fixed 20 px folder glyph.

## [1.1.0] - 2026-12-03

### Added

- List view shows file sizes and recursively summed folder sizes with adaptive B / KB / MB / GB / TB units. Folder scans are bounded, cached briefly, skip symlinks and mark an incomplete total with `≥`.

## [1.0.2] - 2026-11-29

### Documentation

- Add English and Chinese workbench screenshots to the READMEs, captured in an isolated demo workspace.

## [1.0.1] - 2026-11-29

### Fixed

- Normalize real paths through the native implementation so Windows short-name and case differences no longer make valid files look like they escaped the home directory.

## [1.0.0] - 2026-11-29

First public release.

### Added

- Home-directory workbench: folder tree, breadcrumbs, back/forward, in-folder search, hidden-file toggle, grid and list views, resizable sidebar, remembered last folder.
- File operations: new folder, rename, delete with an in-app confirmation dialog, drag-and-drop multi-file upload (20 MB per file, no overwrite), UTF-8 text view/edit (2 MB) with mtime conflict checks and atomic writes.
- Read-only image preview for png / jpg / jpeg / gif / webp / bmp / ico / svg / avif.
- Archive extraction for zip, tar, tar.gz / tgz and single-file gz, with path, symlink, entry-count and size limits and cleanup on failure.
- Built-in terminal: xterm.js over the host `subprocess` PTY service, multiple tabs, clear, expand/fold and draggable height. No native module is built at install time.
- Workbench persistence across sidebar panel switches: the mounted page and terminal session stay alive instead of reloading.
- Read-only file links through `dsh-file-terminal share` and the **Link** action, with `HEAD`, single-range `Range`, sensitive-name checks and a sandbox CSP.
- Host integration: CLI path, home directory and public base URL registered in the shell environment and system prompt; panel and pages follow the host language.
- Cross-platform support for macOS, Linux and Windows, including Windows reserved names and NTFS alternate data streams.
- Host compatibility widened to DSH 0.2.0-rc.2 through the 0.2.x prerelease lines; verified on 0.2.0-rc.2, 0.2.1-rc.5 and 0.2.2-rc.5.
- Engineering: `node --test` unit tests, `npm run verify` pre-publish checks, and a three-OS CI matrix.

### Notes

- Share links are login-free by design; use them on trusted networks or behind an authenticated proxy.
- Licensed under `AGPL-3.0-only`, with a separate commercial license available.
