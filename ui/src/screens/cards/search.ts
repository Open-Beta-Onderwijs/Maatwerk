// SPDX-License-Identifier: AGPL-3.0-or-later

// The search field of a tab (step 53, user 2026-12-09): as the Leerlingen search, at the top of
// the filters (the filter bar moves the field; the text lives in the field itself, so it stays
// across tab visits). The tab redraws once typing settles.

const wired = new WeakSet<HTMLInputElement>();
/** Typing settles this long before the tab redraws (some tabs read files on a draw). */
const SETTLE_MS = 120;

/** The tab's search text (trimmed, lower case); the first call wires typing to `rerender`. */
export function searchQuery(inputId: string, rerender: () => unknown): string {
  const input = document.getElementById(inputId) as HTMLInputElement | null;
  if (!input) return '';
  if (!wired.has(input)) {
    wired.add(input);
    let timer: ReturnType<typeof setTimeout> | undefined;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => void rerender(), SETTLE_MS);
    });
  }
  return input.value.trim().toLowerCase();
}

/** Whether any of the texts contains `query` (already lower case); an empty query matches. */
export function matchesQuery(
  query: string,
  ...texts: readonly (string | number | null | undefined)[]
): boolean {
  return !query || texts.some((t) => t != null && String(t).toLowerCase().includes(query));
}

/** The empty state when the search leaves nothing: "Geen toetsen gevonden voor deze zoekopdracht." */
export function emptyBySearchHtml(many: string): string {
  return `<p class="hint">Geen ${many} gevonden voor deze zoekopdracht.</p>`;
}
