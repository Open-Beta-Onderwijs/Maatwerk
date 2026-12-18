// SPDX-License-Identifier: AGPL-3.0-or-later

// PreToolUse Edit|Write in the reviewer subagent (.claude/agents/reviewer.md): it may write its
// review file under docs/reviews/ (or an archive's reviews/ folder) and nothing else. It reports; it never fixes.

import { block, readInput, repoPath } from './lib.mjs';

const input = await readInput();
const rel = repoPath(input.tool_input?.file_path);
if (!rel || !/^docs\/(archive\/[^/]+\/)?reviews\/[^/]+\.md$/.test(rel))
  block(
    'The reviewer writes only its review file, docs/reviews/<step>.md. Report the fix instead.',
  );
