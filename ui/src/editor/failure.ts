// SPDX-License-Identifier: AGPL-3.0-or-later

import { userMessage } from '../bridge/errors';

/**
 * The text for a failure in the editor's status line (55b.1). An error of the main window is a
 * plain `Error` whose message `userMessage` already made Dutch there (modals/editor.ts); it is
 * shown as is. What the editor's own code throws (a TypeError) is not for the teacher.
 */
export function failureText(error: unknown): string {
  return error instanceof Error && error.name === 'Error' && error.message
    ? error.message
    : userMessage(error);
}
