// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Martin

/**
 * Cross-platform shell selection. A separate module so it can be unit-tested
 * without a terminal implementation.
 */
import fsSync from 'node:fs';
import path from 'node:path';

/** The login flag only makes sense for POSIX-family shells; cmd and PowerShell reject `-l`. */
const POSIX_SHELL = /(?:^|[/\\])(?:ba|z|k|da|fi)?sh(?:\.exe)?$/i;

/**
 * Pick the terminal shell:
 * - Shared: `DSH_FILE_TERMINAL_SHELL` first, then `$SHELL` on POSIX, then `/bin/bash` and `/bin/sh`.
 * - Windows: `DSH_FILE_TERMINAL_SHELL`, `$SHELL` (Git Bash and friends), `%COMSPEC%`, then let
 *   Windows resolve `cmd.exe`. 
 * @param {{ platform?: NodeJS.Platform, env?: NodeJS.ProcessEnv, exists?: (file: string) => boolean }} [options]
 * @returns {{ file: string, args: string[] }}
 */
export function pickShell({ platform = process.platform, env = process.env, exists = fsSync.existsSync } = {}) {
  const absolute = platform === 'win32' ? path.win32.isAbsolute : path.isAbsolute;
  const usable = (candidate) => typeof candidate === 'string'
    && candidate.trim() !== ''
    && absolute(candidate)
    && exists(candidate);
  const shell = (file) => ({ file, args: POSIX_SHELL.test(file) ? ['-l'] : [] });

  for (const candidate of [env.DSH_FILE_TERMINAL_SHELL, env.SHELL]) {
    if (candidate && usable(candidate)) return shell(candidate);
  }

  if (platform === 'win32') {
    if (usable(env.COMSPEC)) return shell(env.COMSPEC);
    // Windows resolves cmd.exe from PATH / System32, so do not require existsSync to hit it.
    return { file: 'cmd.exe', args: [] };
  }

  for (const candidate of ['/bin/bash', '/bin/sh']) {
    if (usable(candidate)) return shell(candidate);
  }
  return { file: '/bin/sh', args: [] };
}
