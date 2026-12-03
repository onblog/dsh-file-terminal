# dsh-file-terminal

A **Files** panel in the DSH sidebar: browse and edit your home directory on top, an interactive shell below, and read-only links for single files.

## Interface

- **Folder tree**: home-rooted, expandable, focused-directory support, drag to resize, double-click to reset.
- **File area**: grid and list views, breadcrumbs, back/forward, in-folder search, hidden-file toggle, item counts, remembered last folder.
- **List sizes**: list view shows each file's size and a recursive folder total with adaptive units; a bounded scan marks an incomplete total with `≥`.
- **Action bar**: rename, view, edit, delete and link for the selected file; folders only get rename and delete.
- **Dialogs**: new folder, rename, text view/edit, image preview, file link, extraction result and delete confirmation. Every dialog is drawn by the plugin; text dialogs can be dragged and saving checks the modification time.
- **Terminal**: xterm.js rendering over the host PTY service, multiple tabs, clear, expand and fold; the session ends when the page closes or the plugin unloads.

## Keyboard

| Keys | Action |
| --- | --- |
| `↑` `↓` | Move focus in the file grid |
| `Enter` | Open a file or folder |
| `Space` | Select the focused item |
| `⌘K` / `Ctrl K` | Focus search |
| `Esc` | Close a dialog or clear search |
| `↑` `↓` on the splitter | Resize the terminal |

## Upload and archives

- **Upload**: press **Upload** for a drop target, or drag files from Finder / Explorer straight onto the file area. Multiple files are allowed, each up to 20 MB, and an existing name is never overwritten.
- **Images**: read-only preview for png / jpg / jpeg / gif / webp / bmp / ico / svg / avif.
- **Extraction**: zip, tar, tar.gz / tgz and single-file gz, into a sibling folder named after the archive (a file for single-file gz).
- **Limits**: ≤ 5000 entries, ≤ 50 MB per file, ≤ 200 MB total; absolute paths, `..` traversal and symlink entries are rejected; existing targets are never overwritten and partial output is removed on failure.

## File API

`/dsh-file-terminal/api/*` and the terminal WebSocket require the host session and only accept relative paths inside the home directory. Delete is not reversible and uploads never overwrite an existing file.

## Read-only links

Use the "Link" action or `dsh-file-terminal share <file>` to get `https://<host>/dsh-file-terminal/raw/<relative-path>`:

- Reads the live file on every request, no snapshot; the URL survives file changes.
- Text renders as UTF-8, images/HTML/PDF/media use native previews, everything else downloads.
- Hidden paths, private keys and common credential names are rejected by the server. **The link itself needs no login**, so share only on trusted networks.
- HTML/SVG runs under a `sandbox` CSP and cannot reach host identity.

## Switching panels

The workbench is kept alive while another sidebar panel is open. Returning to it shows the same folder, scroll position, open dialog and terminal session; nothing reloads, and the shell keeps running in the background.

## Language

The UI follows the host's global language (Chinese / English). The panel passes the active language to both pages, and switching languages reloads them; the CLI help follows `LANG`.

## Platforms

macOS, Linux and Windows. The terminal uses the host's `subprocess` service, so no native module is compiled during installation. On Windows the shell defaults to `%COMSPEC%`; set `DSH_FILE_TERMINAL_SHELL` for PowerShell or Git Bash. `cmd.exe` and PowerShell never receive the POSIX `-l` login flag.

## License

`AGPL-3.0-only`, with a separate commercial license for uses that cannot comply with it.
