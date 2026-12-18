// SPDX-License-Identifier: AGPL-3.0-or-later

// PreToolUse Bash: blocks a command that runs cargo. Git Bash's /usr/bin/link shadows MSVC's
// link.exe, so cargo runs from the PowerShell tool (CLAUDE.md "Commands").

import { block, readInput, runsCargo } from './lib.mjs';

const input = await readInput();
const cmd = input.tool_input?.command ?? '';
if (runsCargo(cmd))
  block(
    "Run cargo from PowerShell, not Bash: Git Bash's /usr/bin/link shadows MSVC link.exe. " +
      'Use the PowerShell tool (no `2>&1` there).',
  );
