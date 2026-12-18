// SPDX-License-Identifier: AGPL-3.0-or-later

// PostToolUse Edit|Write: formats the file with the repository's Prettier when Prettier handles
// its type and .prettierignore does not exclude it (so ui/src/bridge/bindings.ts is never
// touched). Quiet on success; a file Prettier cannot parse is reported to Claude.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, loadPrettier, readInput, repoPath, tell } from './lib.mjs';

const input = await readInput();
const rel = repoPath(input.tool_input?.file_path);
if (!rel) process.exit(0);
const file = resolve(ROOT, rel);
const prettier = loadPrettier();
const info = await prettier.getFileInfo(file, { ignorePath: resolve(ROOT, '.prettierignore') });
if (info.ignored || !info.inferredParser) process.exit(0);
try {
  const text = readFileSync(file, 'utf8');
  const options = (await prettier.resolveConfig(file)) ?? {};
  const out = await prettier.format(text, { ...options, filepath: file });
  if (out !== text) writeFileSync(file, out);
} catch (e) {
  tell(`Prettier could not format ${rel}: ${String(e.message ?? e).split('\n')[0]}`);
}
