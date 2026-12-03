// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * HTTP layer for file operations. Kept separate so route-level tests can run
 * against a real HTTP server without loading the terminal transport.
 */
import path from 'node:path';
import { API_PREFIX, UPLOAD_LIMIT } from './files.js';
import { servePreview, shareUrl } from './share.js';

/** POST body limit: uploads are base64, so allow 1.5x plus a small margin. */
export const API_BODY_LIMIT = UPLOAD_LIMIT * 1.5 + 4096;

export function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function readJson(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('请求内容过大'), { status: 413 });
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

function statusOf(error) {
  if (error.status) return error.status;
  if (error.code === 'ENOENT') return 404;
  if (error.code === 'EEXIST') return 409;
  return 400;
}

/**
 * Build the file API handler.
 * @param {{ service: ReturnType<import('./files.js').createFileService>, baseUrlFor: (req: import('node:http').IncomingMessage) => string }} options
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createApiHandler({ service, baseUrlFor }) {
  return async function handle(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const operation = url.pathname.slice(API_PREFIX.length).replace(/^\//, '');

      if (req.method === 'GET' && operation === 'home') return sendJson(res, 200, { home: service.home });
      if (req.method === 'GET' && operation === 'tree') {
        return sendJson(res, 200, await service.tree(url.searchParams.get('path') || ''));
      }
      if (req.method === 'GET' && operation === 'read') {
        return sendJson(res, 200, await service.read(url.searchParams.get('path') || ''));
      }
      if (req.method === 'GET' && operation === 'preview') {
        return servePreview(service.home, req, res);
      }
      if (req.method === 'GET' && operation === 'link') {
        const file = path.resolve(service.home, url.searchParams.get('path') || '');
        return sendJson(res, 200, { url: await shareUrl(service.home, file, baseUrlFor(req)) });
      }
      if (req.method === 'POST') {
        const input = await readJson(req, API_BODY_LIMIT);
        if (operation === 'sizes') return sendJson(res, 200, { sizes: await service.sizes(input.paths) });
        if (operation === 'write') return sendJson(res, 200, await service.write(input.path, input.content, input.expectedMtime));
        if (operation === 'mkdir') return sendJson(res, 201, await service.mkdir(input.path, input.name));
        if (operation === 'rename') return sendJson(res, 200, await service.rename(input.path, input.name));
        if (operation === 'remove') {
          await service.remove(input.path);
          return sendJson(res, 200, { removed: true });
        }
        if (operation === 'upload') return sendJson(res, 201, await service.upload(input.path, input.name, input.data));
        if (operation === 'extract') return sendJson(res, 201, await service.extract(input.path));
      }
      return sendJson(res, 404, { error: '接口不存在' });
    } catch (error) {
      sendJson(res, statusOf(error), { error: error.message || '文件操作失败' });
    }
  };
}
