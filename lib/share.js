// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Login-free read-only links: map ordinary files inside the home directory to a
 * fixed URL and read them on every request. Sensitive-path checks, content-type
 * detection and Range responses live here.
 */
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isInside } from './files.js';

/** URL prefix of read-only file links. */
export const RAW_PREFIX = '/dsh-file-terminal/raw';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.jsonl', '.csv', '.tsv', '.log', '.xml', '.yaml', '.yml',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.java', '.py', '.sh', '.sql', '.go', '.rs',
  '.toml', '.ini', '.conf',
]);

/** HTML/SVG may run scripts, but inside an opaque sandbox without host identity. */
const SANDBOX_CSP = [
  'sandbox allow-scripts',
  "default-src 'none'",
  "script-src 'unsafe-inline' https: http:",
  "style-src 'unsafe-inline' https: http:",
  'img-src data: blob: https: http:',
  'font-src data: https: http:',
  'media-src blob: https: http:',
  'connect-src https: http:',
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Read-only flags: `O_NOFOLLOW` / `O_NONBLOCK` degrade to a plain read-only open on Windows. */
export function readFlags(flags = constants) {
  return flags.O_RDONLY | (flags.O_NOFOLLOW ?? 0) | (flags.O_NONBLOCK ?? 0);
}

/** Validate and normalize the instance URL so relative paths can be appended. */
export function normalizeBaseUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('实例地址必须是无账号、查询参数和片段的 HTTP(S) 地址');
  }
  return url.href.endsWith('/') ? url.href : `${url.href}/`;
}

/** Reject hidden paths, credential-like names and private keys. Name rules cannot catch every secret, so confirm before sharing. */
export function assertShareable(root, file) {
  const segments = path.relative(root, file).split(path.sep);
  const sensitive = segments.some((segment) => !segment
    || segment.startsWith('.')
    || /[\x00-\x1f\x7f]/.test(segment)
    || /(^|[-_.])(credentials?|secrets?|passwords?|tokens?|api[-_]?keys?)([-_.]|$)/i.test(segment)
    || /^(id_(rsa|dsa|ecdsa|ed25519)(\..*)?|authorized_keys|known_hosts|shadow|passwd|kubeconfig)$/i.test(segment)
    || /\.(pem|key|p12|pfx|jks|keystore|kdbx)$/i.test(segment));
  if (!isInside(root, file) || sensitive) {
    throw new Error('只能访问用户目录内的非隐藏文件，禁止访问私钥、凭据及敏感路径');
  }
}

/** Build a read-only link; both the requested and the resolved path must pass the sensitive-path check. */
export async function shareUrl(home, file, baseUrl) {
  const root = await fs.realpath(home);
  const requested = path.resolve(file);
  const resolved = await fs.realpath(requested);
  assertShareable(path.resolve(home), requested);
  assertShareable(root, resolved);
  const handle = await fs.open(resolved, readFlags());
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('只能分享普通文件');
  } finally {
    await handle.close();
  }
  const segments = path.relative(root, resolved).split(path.sep).filter(Boolean);
  return `${normalizeBaseUrl(baseUrl)}${RAW_PREFIX.slice(1)}/${segments.map(encodeURIComponent).join('/')}`;
}

/** Resolve a request path to a file, rejecting encoded bypasses, traversal and symlink escapes. */
export async function resolveRawTarget(home, requestPath, { platform = process.platform } = {}) {
  if (!requestPath.startsWith(`${RAW_PREFIX}/`)) throw new Error('missing');
  const root = await fs.realpath(home);
  const raw = requestPath.slice(`${RAW_PREFIX}/`.length);
  if (!raw || raw.includes('?') || raw.includes('#')) throw new Error('missing');
  let segments;
  try {
    segments = raw.split('/').map(decodeURIComponent);
  } catch {
    throw new Error('missing');
  }
  if (segments.some((segment) => !segment
    || segment === '.'
    || segment === '..'
    || /[/\\\0]/.test(segment)
    // A Windows `file:stream` name is an NTFS alternate data stream and must be blocked before path checks.
    || (platform === 'win32' && /[:*?"<>|]/.test(segment)))) {
    throw new Error('missing');
  }
  const requested = path.resolve(root, ...segments);
  assertShareable(root, requested);
  const resolved = await fs.realpath(requested);
  assertShareable(root, resolved);
  return { resolved, name: path.basename(resolved) };
}

function contentDisposition(name, inline) {
  const fallback = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
  return `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start < 0) return null;
  return { start, end };
}

/** Detect the type from the extension and first bytes, then stream the file (single-range support). */
async function sendFile({ req, res, handle, stat, name }) {
  const extension = path.extname(name).toLowerCase();
  const sample = Buffer.alloc(Math.min(8192, stat.size));
  await handle.read(sample, 0, sample.length, 0);
  const isText = !sample.includes(0) && (TEXT_EXTENSIONS.has(extension) || !extension);
  const type = MIME[extension] || (isText ? 'text/plain; charset=utf-8' : 'application/octet-stream');
  res.setHeader('content-type', type);
  res.setHeader('content-disposition', contentDisposition(name, type !== 'application/octet-stream'));
  res.setHeader('accept-ranges', 'bytes');
  const range = req.headers.range ? parseRange(req.headers.range, stat.size) : null;
  if (req.headers.range && !range) {
    res.writeHead(416, { 'content-range': `bytes */${stat.size}`, 'content-length': 0 });
    res.end();
    return;
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : stat.size - 1;
  if (range) res.setHeader('content-range', `bytes ${start}-${end}/${stat.size}`);
  res.setHeader('content-length', Math.max(0, end - start + 1));
  res.writeHead(range ? 206 : 200);
  if (req.method === 'HEAD' || stat.size === 0) res.end();
  else await pipeline(handle.createReadStream({ start, end, autoClose: false }), res);
}

/** Handle a read-only link: GET/HEAD with a single Range. */
export async function serveRawFile(home, req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-security-policy', SANDBOX_CSP);
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let handle;
  try {
    const url = new URL(req.url, 'http://localhost');
    const { resolved, name } = await resolveRawTarget(home, url.pathname);
    handle = await fs.open(resolved, readFlags());
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('missing');
    await sendFile({ req, res, handle, stat, name });
  } catch {
    if (res.headersSent) res.destroy();
    else {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('文件不存在或无法访问');
    }
  } finally {
    await handle?.close();
  }
}

/**
 * Authenticated preview: shares the response logic with read-only links but only
 * checks the home-directory boundary, so hidden files can be previewed (the user
 * can already see them in the host).
 */
export async function servePreview(home, req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-security-policy', SANDBOX_CSP);
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let handle;
  try {
    const url = new URL(req.url, 'http://localhost');
    const root = await fs.realpath(home);
    const requested = path.resolve(root, url.searchParams.get('path') || '');
    if (!isInside(root, requested)) throw new Error('missing');
    const resolved = await fs.realpath(requested);
    if (!isInside(root, resolved)) throw new Error('missing');
    handle = await fs.open(resolved, readFlags());
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('missing');
    await sendFile({ req, res, handle, stat, name: path.basename(resolved) });
  } catch {
    if (res.headersSent) res.destroy();
    else {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('文件不存在或无法访问');
    }
  } finally {
    await handle?.close();
  }
}
