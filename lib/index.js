// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * dsh-file-terminal plugin entry: register the file API, read-only links, the workbench
 * pages and the built-in terminal. Only public host extension points are used.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiHandler } from './api.js';
import { API_PREFIX, createFileService } from './files.js';
import { RAW_PREFIX, normalizeBaseUrl, serveRawFile } from './share.js';
import { TERMINAL_WS_PATH, createTerminalHub, terminalAssets } from './terminal.js';

export const name = 'dsh-file-terminal';

const CLI_PATH = fileURLToPath(new URL('./cli.js', import.meta.url));
const WORKBENCH_PATH = '/dsh-file-terminal';
const TERMINAL_PAGE_PATH = '/dsh-file-terminal/terminal';
/**
 * Expose sharing to the host: register the shell environment variables and a
 * system-prompt section so the agent can call the CLI when asked to share a file.
 */
function installShareTools(ctx, home, config) {
  const advertisedBase = () => config.publicUrl
    || (ctx.root ?? ctx).get('webApp')?.getAdvertisedUrl()
    || ctx.webServer.getOrigin();

  ctx.inject(['shellEnv'], (shellCtx) => {
    shellCtx.effect(() => shellCtx.shellEnv.register({
      name: 'dsh-file-terminal-cli',
      variables: {
        DSH_FILE_TERMINAL_CLI: { description: 'dsh-file-terminal CLI 路径，使用 node "$DSH_FILE_TERMINAL_CLI" share <文件> 生成只读 HTTP 链接。' },
        DSH_FILE_TERMINAL_HOME: { description: '允许分享文件的用户目录。' },
        DSH_FILE_TERMINAL_BASE_URL: { description: '实例对外地址，用于拼接分享链接。' },
      },
      resolve: () => ({ DSH_FILE_TERMINAL_CLI: CLI_PATH, DSH_FILE_TERMINAL_HOME: home, DSH_FILE_TERMINAL_BASE_URL: normalizeBaseUrl(advertisedBase()) }),
    }), 'dsh-file-terminal: share CLI environment');
  });

  ctx.inject(['systemPrompt'], (promptCtx) => {
    const cli = `node ${JSON.stringify(CLI_PATH)}`;
    promptCtx.effect(() => promptCtx.systemPrompt.context({
      name: 'dsh-file-terminal:share',
      order: 55,
      interpolate: false,
      text: `## 本地文件链接\n用户需要 HTTP 链接、让别人查看文件或交付浏览器可打开的产物时，用 \`${cli} share "文件路径" --json\`，返回的 url 可直接访问，接口按 PATH 实时读取、无快照和有效期。仅在用户要求分享时使用，先确认内容可公开，勿分享凭据、私钥等秘密文件；完整参数与限制见 \`${cli} --help\`。`,
    }), 'dsh-file-terminal: share context');
  });

  return advertisedBase;
}

export default {
  name,
  inject: ['webServer', 'connection', 'subprocess'],

  apply(ctx, config = {}) {
    const service = createFileService(config.home || os.homedir());
    const apiBaseUrl = (req) => config.publicUrl || `${ctx.webServer.protocol}//${req.headers.host}/`;
    const apiHandler = createApiHandler({ service, baseUrlFor: apiBaseUrl });
    const advertisedBase = installShareTools(ctx, service.home, config);

    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: RAW_PREFIX,
      handler: (req, res) => serveRawFile(service.home, req, res),
    }), 'dsh-file-terminal: read-only shares');

    const terminal = createTerminalHub({ home: service.home, baseUrl: advertisedBase, cliPath: CLI_PATH, subprocess: ctx.subprocess });

    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: async (req, res) => {
        const rejected = ctx.connection.requestRejection(req);
        if (rejected !== undefined) {
          res.writeHead(rejected);
          res.end();
          return;
        }
        await apiHandler(req, res);
      },
    }), 'dsh-file-terminal: file api');

    const pages = [
      [WORKBENCH_PATH, '../public/index.html', 'text/html; charset=utf-8'],
      [TERMINAL_PAGE_PATH, '../public/terminal.html', 'text/html; charset=utf-8'],
      ['/dsh-file-terminal/i18n.js', '../public/i18n.js', 'text/javascript; charset=utf-8'],
    ];
    for (const [route, file, contentType] of pages) {
      ctx.effect(() => ctx.webServer.register({
        kind: 'exact',
        path: route,
        handler: async (_req, res) => {
          const body = await fs.readFile(new URL(file, import.meta.url));
          res.writeHead(200, { 'content-type': contentType, 'cache-control': 'no-store' });
          res.end(body);
        },
      }), `dsh-file-terminal: ${route}`);
    }

    for (const [route, asset] of terminalAssets()) {
      ctx.effect(() => ctx.webServer.register({
        kind: 'exact',
        path: route,
        handler: async (_req, res) => {
          const content = await fs.readFile(asset.file);
          res.writeHead(200, { 'content-type': asset.type, 'cache-control': 'public, max-age=86400' });
          res.end(content);
        },
      }), `dsh-file-terminal: ${path.basename(route)}`);
    }

    ctx.effect(() => ctx.webServer.registerUpgrade({
      path: TERMINAL_WS_PATH,
      handler: (req, socket, head) => {
        if (ctx.connection.requestRejection(req) !== undefined) {
          socket.destroy();
          return;
        }
        terminal.accept(req, socket, head);
      },
    }), 'dsh-file-terminal: terminal websocket');

    ctx.effect(() => () => terminal.dispose(), 'dsh-file-terminal: terminal cleanup');
  },
};
