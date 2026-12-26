// SPDX-License-Identifier: AGPL-3.0-or-later

// ═══════════════════════════════════════════════════════════════════════════════
// Shared SVG icons — used in the exam card menu and on icon buttons app-wide
// ═══════════════════════════════════════════════════════════════════════════════

const svgIcon = (paths: string) =>
  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  split: svgIcon('<path d="M3 9h18M12 13v8M8.5 17.5 12 21l3.5-3.5M7 4h10"/>'),
  dots: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`,
  scores: svgIcon(
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  ),
  // A bar chart: Overzicht openen (step 33).
  overview: svgIcon('<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-9"/>'),
  /** The verzamelkaart of Groepen (board 102): two stacked sheets. */
  stack: svgIcon('<path d="M3 7h13v13H3zM7 3h14v14"/>'),
  rapport: svgIcon(
    '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  ),
  opdrachten: svgIcon(
    '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
  ),
  plus: svgIcon('<path d="M12 5v14M5 12h14"/>'),
  /** Scores exporteren naar CSV (user, 2026-12-10): an arrow down into a tray. */
  download: svgIcon('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>'),
  pen: svgIcon('<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/><path d="m15 5 4 4"/>'),
  /** Verplaatsen… of an onderwerp in the leerlijn (step M5.6): arrows four ways. */
  move: svgIcon(
    '<path d="M12 2v20M2 12h20"/><path d="m9 5 3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>',
  ),
  copy: svgIcon(
    '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  ),
  // Opdracht afdrukken (0.23.1): own drawing, a printer with a sheet coming out.
  print: svgIcon(
    '<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/><path d="M17.5 11h.01"/>',
  ),
  // Openen in de editor (step 34): code brackets.
  editor: svgIcon('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'),
  /** The Rubrics tab's table (index.html): a rubric thread in the message menu (step 51). */
  rubric: svgIcon(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M9 4v16"/>',
  ),
  trash: svgIcon(
    '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>',
  ),
  check: svgIcon('<path d="M20 6 9 17l-5-5"/>'),
  x: svgIcon('<path d="M18 6 6 18M6 6l12 12"/>'),
  ban: svgIcon('<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>'),
  // Projectgroepen (step 22): two people.
  users: svgIcon(
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  ),
  // Berichten (step 48): a speech bubble, Reageer, Versturen, who reads the thread.
  message: svgIcon('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  // The message menu's privacy footer (step 48b).
  lock: svgIcon(
    '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  ),
  reply: svgIcon('<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>'),
  send: svgIcon('<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>'),
  eye: svgIcon(
    '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  ),
};
