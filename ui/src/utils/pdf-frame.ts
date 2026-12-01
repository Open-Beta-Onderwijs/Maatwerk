// SPDX-License-Identifier: AGPL-3.0-or-later

// The embedded PDF viewer (pdf-viewer.html) and its parent page.

/** The viewer's message for "Afdrukken" (pdf-viewer.ts). */
export const PRINT_PDF = 'print-pdf';

/** True for the viewer's "Afdrukken" request; messages from another origin are ignored. */
export function isPrintRequest(e: MessageEvent): boolean {
  return (
    e.origin === window.location.origin && (e.data as { type?: unknown } | null)?.type === PRINT_PDF
  );
}
