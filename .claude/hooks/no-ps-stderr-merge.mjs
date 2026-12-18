// SPDX-License-Identifier: AGPL-3.0-or-later

// PreToolUse PowerShell: blocks `2>&1` / `*>&1`. In Windows PowerShell 5.1 it turns a native
// program's stderr into error records, so a passing cargo/npm/node run reports failure.

import { block, psMergesStderr, readInput } from './lib.mjs';

const input = await readInput();
const cmd = input.tool_input?.command ?? '';
if (psMergesStderr(cmd))
  block(
    "No `2>&1` / `*>&1` in PowerShell 5.1: a native program's stderr becomes NativeCommandError " +
      'and a passing run fails. Drop it (stderr is captured anyway), redirect to a file with ' +
      '`*> file.txt`, or use `cmd /c "<command> 2>&1" | Select-String ...`.',
  );
