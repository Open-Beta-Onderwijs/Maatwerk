// SPDX-License-Identifier: AGPL-3.0-or-later

// PostToolUse Edit|Write on Rust that can change the Tauri command types (src-tauri/src, or a
// specta type): reminds to regenerate ui/src/bridge/bindings.ts. Does not block.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, readInput, repoPath, tell, touchesBindings } from './lib.mjs';

const input = await readInput();
const rel = repoPath(input.tool_input?.file_path);
if (!rel || !rel.endsWith('.rs')) process.exit(0);
let text = '';
try {
  text = readFileSync(resolve(ROOT, rel), 'utf8');
} catch {
  process.exit(0);
}
if (touchesBindings(rel, text))
  tell(
    `${rel} may change the command bindings: if a command or a type it uses changed, run ` +
      '`npm run bindings` from PowerShell before `cargo test` (the test fails on stale bindings).',
  );
