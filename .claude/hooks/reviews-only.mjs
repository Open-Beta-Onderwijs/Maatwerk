// SPDX-License-Identifier: AGPL-3.0-or-later

// PreToolUse Edit|Write in the reviewer subagent (.claude/agents/reviewer.md). In the repository it
// may write its review file under docs/reviews/ (or an archive's reviews/ folder) and nothing else;
// outside it, scratch files. It reports; it never fixes.

import { block, readInput, reviewerMayWrite } from './lib.mjs';

const input = await readInput();
if (!reviewerMayWrite(input.tool_input?.file_path))
  block(
    'In the repository the reviewer writes only its review file, docs/reviews/<step>.md: report the fix ' +
      'instead. Scratch files go in the scratchpad, by their full path.',
  );
