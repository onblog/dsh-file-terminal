// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Host terminal: start a PTY through the host subprocess service and bridge it to
 * the browser over a WebSocket. No native module is required, so installation
 * compiles nothing; the host still checks the session before the upgrade.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { WebSocket, WebSocketServer } from 'ws';
import { pickShell } from './shell.js';

const require = createRequire(import.meta.url);

/** Terminal WebSocket path. */
export const TERMINAL_WS_PATH = '/dsh-file-terminal/terminal/ws';
/** Static asset prefix. */
export const ASSET_PREFIX = '/dsh-file-terminal/assets';

const HIGHLIGHT_LANGUAGES = ['bash', 'css', 'diff', 'go', 'java', 'javascript', 'json', 'kotlin', 'markdown', 'python', 'rust', 'sql', 'typescript', 'xml', 'yaml'];
const MAX_FRAME_BYTES = 64 * 1024;
/** Upper bound for terminal-session teardown. */
const TERMINAL_GRACE_MS = 5000;

/** Front-end assets served at fixed paths (xterm, syntax highlighting). */
export function terminalAssets() {
  const xtermRoot = path.resolve(path.dirname(require.resolve('@xterm/xterm')), '..');
  const fitAddonRoot = path.resolve(path.dirname(require.resolve('@xterm/addon-fit')), '..');
  const highlightRoot = path.dirname(require.resolve('@highlightjs/cdn-assets/highlight.min.js'));
  const assets = new Map([
    [`${ASSET_PREFIX}/xterm.js`, { file: path.join(xtermRoot, 'lib/xterm.js'), type: 'text/javascript; charset=utf-8' }],
    [`${ASSET_PREFIX}/xterm.css`, { file: path.join(xtermRoot, 'css/xterm.css'), type: 'text/css; charset=utf-8' }],
    [`${ASSET_PREFIX}/addon-fit.js`, { file: path.join(fitAddonRoot, 'lib/addon-fit.js'), type: 'text/javascript; charset=utf-8' }],
    [`${ASSET_PREFIX}/highlight.js`, { file: path.join(highlightRoot, 'highlight.min.js'), type: 'text/javascript; charset=utf-8' }],
    [`${ASSET_PREFIX}/highlight-light.css`, { file: path.join(highlightRoot, 'styles/github.min.css'), type: 'text/css; charset=utf-8' }],
    [`${ASSET_PREFIX}/highlight-dark.css`, { file: path.join(highlightRoot, 'styles/github-dark.min.css'), type: 'text/css; charset=utf-8' }],
  ]);
  for (const language of HIGHLIGHT_LANGUAGES) {
    assets.set(`${ASSET_PREFIX}/highlight-languages/${language}.min.js`, {
      file: path.join(highlightRoot, 'languages', `${language}.min.js`),
      type: 'text/javascript; charset=utf-8',
    });
  }
  return assets;
}

/**
 * Resolve the terminal shell. The host `terminalEnvironment` supplies the platform
 * and login shell; this plugin still honors `DSH_FILE_TERMINAL_SHELL` and platform defaults.
 */
async function resolveShell(subprocess) {
  const facts = await subprocess.terminalEnvironment();
  const platform = facts.platform === 'windows' ? 'win32' : process.platform;
  const env = { ...process.env };
  if (facts.defaultShell) env.SHELL = facts.defaultShell;
  const shell = pickShell({ platform, env });
  return { argv: [await subprocess.resolveExecutable(shell.file), ...shell.args], platform };
}

/**
 * Create the terminal service.
 * @param {{ home: string, baseUrl: () => string, cliPath: string, subprocess: import('@deepseek-ai/dsh-subprocess').SubprocessRuntime }} options
 */
export function createTerminalHub({ home, baseUrl, cliPath, subprocess }) {
  const server = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
  const sessions = new Set();

  async function spawn(client) {
    const { argv, platform } = await resolveShell(subprocess);
    const terminal = await subprocess.spawnTerminal({
      argv,
      cwd: home,
      rows: 24,
      cols: 100,
      terminalType: 'xterm-256color',
      graceMs: TERMINAL_GRACE_MS,
      // Declare only the variables this plugin needs. The subprocess service scrubs and
      // forwards the rest of the environment, so host credentials are never re-added.
      env: {
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        ...(platform === 'win32' ? {} : { HOME: home, PWD: home }),
        DSH_FILE_TERMINAL_CLI: cliPath,
        DSH_FILE_TERMINAL_HOME: home,
        DSH_FILE_TERMINAL_BASE_URL: baseUrl(),
      },
    });
    sessions.add(terminal);

    const send = (payload) => {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(payload));
    };
    const onData = (chunk) => send({ type: 'output', data: chunk.toString() });
    terminal.output.on('data', onData);

    let closed = false;
    const dispose = async () => {
      if (closed) return;
      closed = true;
      terminal.output.off('data', onData);
      sessions.delete(terminal);
      try {
        await terminal.terminate();
      } catch {}
    };

    terminal.done.then((outcome) => {
      sessions.delete(terminal);
      if (client.readyState === WebSocket.OPEN) client.close(1000, `shell exited: ${outcome?.exitCode ?? 0}`);
    }, (error) => {
      if (client.readyState === WebSocket.OPEN) client.close(1011, String(error?.message || 'terminal failed').slice(0, 120));
    });

    client.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (message?.type === 'input' && typeof message.data === 'string' && Buffer.byteLength(message.data) <= MAX_FRAME_BYTES) {
        terminal.write(message.data).catch(() => {});
      }
      if (message?.type === 'resize' && Number.isInteger(message.cols) && Number.isInteger(message.rows)) {
        const cols = Math.max(20, Math.min(message.cols, 300));
        const rows = Math.max(5, Math.min(message.rows, 120));
        terminal.resize(cols, rows).catch(() => {});
      }
    });
    client.once('close', dispose);
    client.once('error', dispose);
    send({ type: 'ready', cwd: home });
  }

  return {
    /** Take over an upgrade request after host authentication. */
    accept(req, socket, head) {
      server.handleUpgrade(req, socket, head, (client) => {
        spawn(client).catch((error) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'error', message: error?.message || '终端启动失败' }));
            client.close(1011, 'terminal unavailable');
          }
        });
      });
    },

    /** End every terminal session on plugin unload or page rebuild. */
    dispose() {
      for (const terminal of sessions) {
        terminal.terminate().catch(() => {});
      }
      sessions.clear();
      for (const client of server.clients) client.close();
      server.close();
    },
  };
}
