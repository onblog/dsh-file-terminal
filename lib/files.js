// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Home-directory file service: every read and write stays inside the home
 * directory captured at startup. Only Node built-ins are used, which keeps it
 * easy to test in isolation.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { ArchiveError, archiveStem, archiveType, extractArchive } from './archive.js';

/** Largest text file the built-in editor opens. */
export const TEXT_LIMIT = 2 * 1024 * 1024;
/** Largest single upload. */
export const UPLOAD_LIMIT = 20 * 1024 * 1024;
/** URL prefix of the file API. */
export const API_PREFIX = '/dsh-file-terminal/api';
/** Listing concurrency: sequential stat calls make huge folders feel slow. */
export const TREE_CONCURRENCY = 8;

/** Native realpath keeps short-name and case normalization consistent with the synchronous root. */
const realpathNative = promisify(fsSync.realpath.native);

/** File operation error carrying an HTTP status code. */
export class FileError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'FileError';
    this.status = status;
  }
}

/** Whether `target` is inside `root` (root itself included). */
export function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

/** Windows reserved device names cannot be opened or deleted normally once created. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * Validate a name used for create, rename or upload. On Windows, also reject
 * forms the filesystem refuses: illegal characters, reserved device names and a
 * trailing dot (Windows silently drops it, so the result would differ from the
 * request). Surrounding spaces are trimmed on every platform.
 */
/** Map with bounded concurrency that preserves result order. */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function assertEntryName(name, message, platform = process.platform) {
  if (typeof name !== 'string' || !name.trim() || name === '.' || name === '..' || /[/\\\0]/.test(name)) {
    throw new FileError(400, message);
  }
  const trimmed = name.trim();
  if (platform === 'win32') {
    if (/[:*?"<>|]/.test(trimmed) || trimmed.endsWith('.') || WINDOWS_RESERVED.test(trimmed)) {
      throw new FileError(400, `${message}：Windows 不允许保留名、非法字符或以空格、点结尾的名称`);
    }
  }
  return trimmed;
}

/**
 * Create the file service.
 * @param {string} home Home directory that may be accessed; resolved to its real path.
 */
export function createFileService(home, { platform = process.platform } = {}) {
  const root = fsSync.realpathSync.native(home);
  const relativeTo = (absolute) => path.relative(root, absolute).split(path.sep).join('/');

  /**
   * Resolve a client-supplied relative path and reject escapes and symlink
   * targets outside the home directory. With `keepLink`, return the unresolved
   * path so rename and delete operate on the link itself.
   */
  async function locate(input, { allowMissing = false, keepLink = false } = {}) {
    if (typeof input !== 'string' || input.includes('\0')) throw new FileError(400, '路径无效');
    const requested = path.resolve(root, input === '' ? '.' : input);
    if (!isInside(root, requested)) throw new FileError(403, '只能访问用户目录及其子目录');
    let resolved;
    try {
      resolved = await realpathNative(requested);
    } catch (error) {
      if (error.code === 'ENOENT' && !allowMissing) throw new FileError(404, '文件或目录不存在');
      if (!allowMissing || error.code !== 'ENOENT') throw error;
      const parent = await realpathNative(path.dirname(requested));
      if (!isInside(root, parent)) throw new FileError(403, '路径超出用户目录');
      resolved = path.join(parent, path.basename(requested));
    }
    if (!isInside(root, resolved)) throw new FileError(403, '符号链接目标超出用户目录');
    return keepLink ? requested : resolved;
  }

  /** Describe one directory entry; symlinks are only followed inside the home directory. */
  async function describe(dir, name) {
    const candidate = path.join(dir, name);
    const stat = await fs.lstat(candidate);
    const isSymlink = stat.isSymbolicLink();
    let targetStat = stat;
    let broken = false;
    if (isSymlink) {
      try {
        targetStat = await fs.stat(await locate(relativeTo(candidate)));
      } catch {
        broken = true;
      }
    }
    return {
      name,
      path: relativeTo(candidate),
      isDir: !broken && targetStat.isDirectory(),
      isSymlink,
      broken,
      hidden: name.startsWith('.'),
      size: targetStat.size,
      mtimeMs: targetStat.mtimeMs,
    };
  }

  return {
    home: root,

    /** List a directory; callers cannot choose another root. */
    async tree(dir) {
      const target = await locate(dir);
      const stat = await fs.stat(target);
      if (!stat.isDirectory()) throw new FileError(400, '目标不是文件夹');
      const names = (await fs.readdir(target)).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' }));
      const described = await mapLimit(names, TREE_CONCURRENCY, async (name) => {
        try {
          return await describe(target, name);
        } catch {
          return undefined;
        }
      });
      return { home: root, path: relativeTo(target), entries: described.filter(Boolean) };
    },

    /** Read a text file and return its mtime as the conflict baseline for saving. */
    async read(file) {
      const target = await locate(file);
      const stat = await fs.stat(target);
      if (!stat.isFile()) throw new FileError(400, '只能编辑普通文件');
      if (stat.size > TEXT_LIMIT) throw new FileError(413, '文件超过 2 MB，不能在内置编辑器中打开');
      const buffer = await fs.readFile(target);
      if (buffer.includes(0)) throw new FileError(415, '二进制文件不能在内置编辑器中编辑');
      return { content: buffer.toString('utf8'), size: stat.size, mtimeMs: stat.mtimeMs };
    },

    /** Write a text file only when the mtime still matches, to avoid clobbering external edits. */
    async write(file, content, expectedMtime) {
      const target = await locate(file);
      const stat = await fs.stat(target);
      if (!stat.isFile()) throw new FileError(400, '只能编辑普通文件');
      if (typeof content !== 'string' || Buffer.byteLength(content) > TEXT_LIMIT) throw new FileError(413, '文件超过 2 MB');
      if (typeof expectedMtime !== 'number' || stat.mtimeMs !== expectedMtime) {
        throw new FileError(409, '文件已在其他位置修改，请重新载入后再保存');
      }
      const temp = `${target}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(temp, content, { flag: 'wx', mode: stat.mode });
        await fs.rename(temp, target);
      } finally {
        await fs.rm(temp, { force: true });
      }
      const next = await fs.stat(target);
      return { mtimeMs: next.mtimeMs, size: next.size };
    },

    async mkdir(dir, name) {
      const folder = assertEntryName(name, '文件夹名称无效', platform);
      const parent = await locate(dir);
      const target = path.join(parent, folder);
      if (!isInside(root, target)) throw new FileError(403, '路径超出用户目录');
      try {
        await fs.mkdir(target);
      } catch (error) {
        if (error.code === 'EEXIST') throw new FileError(409, '同名文件或文件夹已存在');
        throw error;
      }
      return { path: relativeTo(target) };
    },

    async rename(file, name) {
      const nextName = assertEntryName(name, '名称无效', platform);
      const source = await locate(file, { keepLink: true });
      const target = path.join(path.dirname(source), nextName);
      if (!isInside(root, target)) throw new FileError(403, '路径超出用户目录');
      try {
        await fs.lstat(target);
        throw new FileError(409, '目标名称已存在');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await fs.rename(source, target);
      return { path: relativeTo(target) };
    },

    async remove(file) {
      const target = await locate(file, { keepLink: true });
      if (target === root) throw new FileError(403, '不能删除用户目录');
      await fs.rm(target, { recursive: true, force: false });
    },

    /** Upload one file as base64; an existing name is never overwritten. */
    async upload(dir, name, data) {
      const safeName = assertEntryName(name, '文件名无效', platform);
      if (typeof data !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) {
        throw new FileError(400, '上传内容格式无效');
      }
      const bytes = Buffer.from(data, 'base64');
      if (bytes.length > UPLOAD_LIMIT) throw new FileError(413, '单个文件不能超过 20 MB');
      const parent = await locate(dir);
      const target = path.join(parent, safeName);
      if (!isInside(root, target)) throw new FileError(403, '路径超出用户目录');
      let handle;
      try {
        handle = await fs.open(target, 'wx', 0o600);
      } catch (error) {
        if (error.code === 'EEXIST') throw new FileError(409, '同名文件已存在');
        throw error;
      }
      try {
        await handle.writeFile(bytes);
      } finally {
        await handle.close();
      }
      return { path: relativeTo(target), size: bytes.length };
    },

    /**
     * Extract zip / tar / tar.gz / gz into a sibling folder named after the archive
     * (single-file gz becomes a file). An existing target is never overwritten,
     * and partial output is removed on failure.
     */
    async extract(file) {
      const source = await locate(file);
      const stat = await fs.stat(source);
      if (!stat.isFile()) throw new FileError(400, '只能解压普通文件');
      const name = path.basename(source);
      const type = archiveType(name);
      if (!type) throw new FileError(415, '不支持的解压格式，支持 zip、tar、tar.gz / tgz、gz');
      const destination = path.join(path.dirname(source), archiveStem(name));
      if (!isInside(root, destination)) throw new FileError(403, '路径超出用户目录');
      try {
        await fs.lstat(destination);
        throw new FileError(409, type === 'gzip' ? '同名文件已存在' : '同名文件夹已存在');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      if (type !== 'gzip') {
        try {
          await fs.mkdir(destination);
        } catch (error) {
          if (error.code === 'EEXIST') throw new FileError(409, '同名文件夹已存在');
          throw error;
        }
      }
      try {
        const result = await extractArchive({ type, source, destination });
        return { path: relativeTo(destination), entries: result.entries, directory: type !== 'gzip' };
      } catch (error) {
        await fs.rm(destination, { recursive: true, force: true });
        if (error instanceof ArchiveError) throw new FileError(error.status, error.message);
        throw error;
      }
    },
  };
}
