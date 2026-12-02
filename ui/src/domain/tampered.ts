// SPDX-License-Identifier: AGPL-3.0-or-later

// Afgeschermde files that do not open (ADR-0012 item 7): changed, swapped or
// truncated outside Maatwerk. The core skips them in lists and refuses every
// save to them (error code `tampered`) until the admin restores them from a
// snapshot in Instellingen › Gegevenscontrole. Never a silent fallback.

export const TAMPERED_CODE = 'tampered';

/** Why a save to such a file was refused (after "Niet opgeslagen: "). */
export const TAMPERED_SAVE_REASON =
  'dit bestand is gewijzigd buiten Maatwerk en blijft alleen-lezen tot de beheerder het ' +
  'herstelt uit een snapshot (Instellingen › Gegevenscontrole).';

/** A read or save the core refused because the file does not open. */
export function isTamperedError(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === TAMPERED_CODE;
}

/** The notice for the files that did not open; `''` when there are none. */
export function tamperedNotice(paths: readonly string[], isAdmin: boolean): string {
  if (!paths.length) return '';
  const what =
    paths.length === 1
      ? `1 bestand is gewijzigd buiten Maatwerk (${paths[0]})`
      : `${paths.length} bestanden zijn gewijzigd buiten Maatwerk`;
  const fix = isAdmin
    ? 'Herstel ze uit een snapshot in Instellingen › Gegevenscontrole.'
    : 'Vraag de beheerder ze te herstellen uit een snapshot.';
  return `${what}: ze openen niet, worden niet getoond en kunnen niet worden opgeslagen. ${fix}`;
}
