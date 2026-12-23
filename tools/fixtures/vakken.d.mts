// SPDX-License-Identifier: AGPL-3.0-or-later
// Types of what the UI tests use of vakken.mjs.

export function schoolVakken(options: {
  schoolsoorten: string[];
  secties: string[];
  combinaties?: Record<string, { schoolsoorten?: string[][]; vakken?: string[][] }>;
  extra?: Record<string, object>;
}): { vakken: Record<string, object>; secties: Record<string, object> };
