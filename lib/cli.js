#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * dsh-file-terminal CLI: turn a file inside the home directory into a read-only HTTP link.
 * It only validates, encodes and joins URLs; it copies nothing, writes nothing
 * and creates no snapshot.
 */
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { shareUrl } from './share.js';

const chinese = String(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '').toLowerCase().startsWith('zh');

const HELP = chinese
  ? `用法：
  dsh-file-terminal share <文件> [--base-url https://example.com/] [--json]

把用户目录内的文件拼接为只读 HTTP 链接。文件内容由 dsh-file-terminal 接口按请求读取，
文件修改后原链接仍然生效；链接本身不包含宿主登录凭证。
文本、HTML、图片、PDF、音视频优先在浏览器打开，其他格式下载。
实例地址默认读取 DSH_FILE_TERMINAL_BASE_URL 或宿主 DSH_WEB_URL，也可用 --base-url 指定。
在宿主终端里可用 node "$DSH_FILE_TERMINAL_CLI" 代替 dsh-file-terminal。`
  : `Usage:
  dsh-file-terminal share <file> [--base-url https://example.com/] [--json]

Turn a file inside the home directory into a read-only HTTP link. dsh-file-terminal reads the
file on every request, so the link keeps working after the file changes; the link
itself carries no host credentials.
Text, HTML, images, PDF and media open in the browser; other types download.
The instance address comes from --base-url, DSH_FILE_TERMINAL_BASE_URL or the host DSH_WEB_URL.
Inside the host terminal, node "$DSH_FILE_TERMINAL_CLI" behaves the same way.`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'base-url': { type: 'string' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(HELP);
  } else {
    if (positionals.length !== 2 || positionals[0] !== 'share') throw new Error(HELP);
    const home = process.env.DSH_FILE_TERMINAL_HOME || os.homedir();
    const base = values['base-url'] || process.env.DSH_FILE_TERMINAL_BASE_URL || process.env.DSH_WEB_URL;
    if (!base) {
      throw new Error(chinese
        ? '无法确定实例地址，请使用 --base-url 指定，例如 https://example.com/'
        : 'Cannot determine the instance URL; pass --base-url, for example https://example.com/');
    }
    const input = positionals[1];
    const file = input === '~' ? home : input.startsWith('~/') ? path.join(home, input.slice(2)) : path.resolve(input);
    const url = await shareUrl(home, file, base);
    console.log(values.json ? JSON.stringify({ url }) : url);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
