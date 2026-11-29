// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Archive extraction for zip, tar, tar.gz / tgz and single-file gz.
 * The target is a sibling folder named after the archive (a file for single-file gz).
 * Entry count, per-file size and total size are bounded, and traversal,
 * absolute paths and link entries are rejected.
 */
import fs from 'node:fs/promises';
import { createWriteStream, createReadStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { createGunzip } from 'node:zlib';
import AdmZip from 'adm-zip';
import * as tar from 'tar';

/** Limits applied to one archive. */
export const ARCHIVE_LIMITS = {
  entries: 5000,
  fileBytes: 50 * 1024 * 1024,
  totalBytes: 200 * 1024 * 1024,
};

/** Extraction error carrying an HTTP status code. */
export class ArchiveError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ArchiveError';
    this.status = status;
  }
}

const KINDS = [
  { suffix: '.tar.gz', type: 'tar' },
  { suffix: '.tgz', type: 'tar' },
  { suffix: '.zip', type: 'zip' },
  { suffix: '.tar', type: 'tar' },
  { suffix: '.gz', type: 'gzip' },
];

/** Detect the archive type from the file name; undefined when unsupported. */
export function archiveType(name) {
  const lower = name.toLowerCase();
  return KINDS.find((kind) => lower.endsWith(kind.suffix))?.type;
}

/** Strip the archive suffix to get the extraction target name. */
export function archiveStem(name) {
  const lower = name.toLowerCase();
  const kind = KINDS.find((item) => lower.endsWith(item.suffix));
  const stem = kind ? name.slice(0, name.length - kind.suffix.length) : name;
  return stem.trim() || 'archive';
}

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

/** Normalize separators and reject absolute paths, empty segments and `..`. */
export function safeEntrySegments(entryName) {
  const normalized = String(entryName).replace(/\\/g, '/').replace(/^\.\//, '');
  const segments = normalized.split('/').filter(Boolean);
  if (!segments.length || path.posix.isAbsolute(normalized)) throw new ArchiveError(400, '压缩包内含非法路径');
  for (const segment of segments) {
    if (segment === '.' || segment === '..' || /[\0]/.test(segment)) throw new ArchiveError(400, '压缩包内含越界路径');
  }
  return segments;
}

function budget() {
  return { entries: 0, total: 0 };
}

function charge(state, size) {
  state.entries += 1;
  state.total += size;
  if (state.entries > ARCHIVE_LIMITS.entries) throw new ArchiveError(413, '压缩包条目过多');
  if (size > ARCHIVE_LIMITS.fileBytes) throw new ArchiveError(413, '压缩包内单个文件超过 50 MB');
  if (state.total > ARCHIVE_LIMITS.totalBytes) throw new ArchiveError(413, '解压后总体积超过 200 MB');
}

async function writeEntry(root, segments, data) {
  const target = path.resolve(root, ...segments);
  if (!inside(root, target)) throw new ArchiveError(400, '压缩包内含越界路径');
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.writeFile(target, data, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw new ArchiveError(409, '目标文件夹已存在同名文件');
    throw error;
  }
}

async function extractZip(source, destination) {
  const zip = new AdmZip(source);
  const state = budget();
  for (const entry of zip.getEntries()) {
    const segments = safeEntrySegments(entry.entryName);
    const mode = (entry.attr >>> 16) & 0o170000;
    if (mode === 0o120000) throw new ArchiveError(400, '压缩包内含符号链接，已拒绝解压');
    if (entry.isDirectory) {
      charge(state, 0);
      await fs.mkdir(path.resolve(destination, ...segments), { recursive: true });
      continue;
    }
    const declared = Number(entry.header.size) || 0;
    charge(state, declared);
    const data = entry.getData();
    if (data.length > ARCHIVE_LIMITS.fileBytes) throw new ArchiveError(413, '压缩包内单个文件超过 50 MB');
    await writeEntry(destination, segments, data);
  }
  return { entries: state.entries };
}

async function extractTar(source, destination) {
  const state = budget();
  const allowed = new Set();
  const listed = [];
  await tar.list({
    file: source,
    onReadEntry(entry) {
      const segments = safeEntrySegments(entry.path);
      if (entry.type === 'SymbolicLink' || entry.type === 'Link') {
        throw new ArchiveError(400, '压缩包内含链接条目，已拒绝解压');
      }
      charge(state, Number(entry.size) || 0);
      if (entry.type === 'Directory') {
        listed.push({ segments, directory: true });
      } else if (entry.type === 'File') {
        listed.push({ segments, directory: false });
        allowed.add(entry.path);
      }
      entry.resume();
    },
  });
  await fs.mkdir(destination, { recursive: true });
  for (const item of listed) {
    if (item.directory) await fs.mkdir(path.resolve(destination, ...item.segments), { recursive: true });
  }
  await tar.extract({
    file: source,
    cwd: destination,
    preservePaths: false,
    filter: (entryPath) => allowed.has(entryPath),
  });
  return { entries: state.entries };
}

/** Single-file gz: write to `destination` while enforcing the total size limit. */
async function extractGzip(source, destination) {
  let total = 0;
  const limit = ARCHIVE_LIMITS.fileBytes;
  const counter = new Transform({
    transform(chunk, _encoding, callback) {
      total += chunk.length;
      if (total > limit) {
        callback(new ArchiveError(413, '解压后文件超过 50 MB'));
        return;
      }
      callback(null, chunk);
    },
  });
  try {
    await pipeline(
      createReadStream(source),
      createGunzip(),
      counter,
      createWriteStream(destination, { flags: 'wx' }),
    );
  } catch (error) {
    await fs.rm(destination, { force: true });
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError(400, '压缩包损坏或格式不受支持');
  }
  return { entries: 1 };
}

/**
 * Extract `source` into `destination`.
 * The caller owns path validation, target-exists checks and failure cleanup.
 */
export async function extractArchive({ type, source, destination }) {
  try {
    if (type === 'zip') return await extractZip(source, destination);
    if (type === 'tar') return await extractTar(source, destination);
    if (type === 'gzip') return await extractGzip(source, destination);
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError(400, `解压失败：${error.message || '压缩包损坏'}`);
  }
  throw new ArchiveError(415, '不支持的解压格式');
}
