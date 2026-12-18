// SPDX-License-Identifier: AGPL-3.0-or-later

// PostToolUse Write: a source or config file without the SPDX line (tools/check-spdx.sh), or a
// new Markdown file without it, gets a reminder. Does not block.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, missingSpdx, readInput, repoPath, tell } from './lib.mjs';

const input = await readInput();
const rel = repoPath(input.tool_input?.file_path);
if (!rel) process.exit(0);
let text;
try {
  text = readFileSync(resolve(ROOT, rel), 'utf8');
} catch {
  process.exit(0);
}
if (missingSpdx(rel, text, input.tool_response?.type !== 'update'))
  tell(
    `${rel} has no "SPDX-License-Identifier: AGPL-3.0-or-later" line: add it as the first line in ` +
      "the file's comment syntax (Markdown: an HTML comment; after the frontmatter in .claude/).",
  );
