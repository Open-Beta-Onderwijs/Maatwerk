// SPDX-License-Identifier: AGPL-3.0-or-later

// Small parts shared by the overview charts and tables (design spec 3.10, step 29): the test
// badge, the grade pill of the overviews, the axis position of a grade and the "gem. ± SD"
// line. Values computed at render time go through the style data attributes (the CSP forbids
// style="", utils/style-data.ts).

import { attemptCode } from '../domain/exam-info';
import { signedPoints } from '../domain/po-grading';
import {
  countText,
  examFailCountText,
  type FailCountText,
  formatFixed,
  formatGrade,
  formatHint,
  formatShown,
} from '../domain/format';
import {
  GRADE_BAR,
  gradeBarColor,
  gradeTextColor,
  isFail,
  shownTextColor,
} from '../domain/grade-colors';
import type { Shown } from '../domain/numbers';
import type { TestKind } from '../domain/test-type';
import { testBadgeHtml } from '../components/test-badge';
import { pct, stats, type AverageFormat } from '../domain/statistics';
import type { Exam } from '../domain/types';
import { esc } from '../utils/html';
import { inkortbaar } from '../utils/krap';

/** The type badge of a test (spec 2.5), with an optional tooltip. */
export function examBadgeHtml(exam: Exam, title?: string): string {
  return testBadgeHtml(exam, attemptCode(exam), title);
}

/** The kind class of a chart part in the test's type colour (`ov-kind--se`, ...). */
export function kindClass(kind: TestKind): string {
  return `ov-kind--${kind}`;
}

/**
 * A grade pill of the overviews (board 45): `—` muted for no grade, grey italic for a diagnostic
 * test (it counts for nothing), bold below 5,5.
 */
export function ovPillHtml(g: number | null, diagnostic = false, overridden = false): string {
  if (g === null) return '<span class="ov-pill ov-pill--none">—</span>';
  if (diagnostic) return `<span class="ov-pill ov-pill--diag">${formatGrade(g)}</span>`;
  const fail = isFail(g) ? ' ov-pill--fail' : '';
  // Written over by hand: the accent of `.xo-grade--override`, not the grade's colours.
  if (overridden) return `<span class="ov-pill ov-pill--tip${fail}">${formatGrade(g)}</span>`;
  return `<span class="ov-pill${fail}" data-border-color="${gradeBarColor(g)}" data-color="${gradeTextColor(g)}">${formatGrade(g)}</span>`;
}

/**
 * The pill of a student average as shown (decisions 91-93): the core's value with the format's
 * decimals, red from its fail flag, the format in the hover text.
 */
export function ovShownPillHtml(s: Shown | null, fmt: AverageFormat): string {
  if (s === null) return '<span class="ov-pill ov-pill--none">—</span>';
  const fail = s.fails ? ' ov-pill--fail' : '';
  const border = s.fails ? GRADE_BAR.fail : gradeBarColor(s.shown);
  return `<span class="ov-pill${fail}" title="${esc(formatHint(fmt))}" data-border-color="${border}" data-color="${shownTextColor(s)}">${formatShown(s.shown, fmt)}</span>`;
}

/** Position of a grade on a 1-10 axis, in percent (clamped). */
export function axisPct(g: number): number {
  return Math.max(0, Math.min(100, ((g - 1) / 9) * 100));
}

/**
 * "gem. 6,4 ± 1,4 · 3 onvoldoendes (30%)", the mean in its grade colour (spec 3.10). `failText`
 * words the count: singular in the Groepen overviews, plural for exams (decision 195). In a line with
 * `data-krap` it gets shorter when there is no room (utils/krap.ts).
 */
export function meanLineHtml(grades: readonly number[], failText: FailCountText): string {
  const s = grades.length ? stats([...grades]) : null;
  if (!s) return '<span class="ov-meanline">Nog geen cijfers</span>';
  const fails = grades.filter((g) => isFail(g)).length;
  return (
    `<span class="ov-meanline">gem. <b data-color="${gradeTextColor(s.mean)}">${formatFixed(s.mean)}</b>` +
    ` ± ${formatFixed(s.sd)} · ${inkortbaar(failText(fails, s.fails))}</span>`
  );
}

/**
 * "7 onvoldoendes (6%)" over exam grades (decision 195): the crate's fail count and percentage;
 * empty without grades.
 */
export function examFailsText(grades: readonly number[]): string {
  const s = grades.length ? stats([...grades]) : null;
  return s ? examFailCountText(grades.filter((g) => isFail(g)).length, s.fails) : '';
}

/** "1 leerling" / "12 leerlingen". */
export function studentCount(n: number): string {
  return countText(n, 'leerling', 'leerlingen');
}

/** A whole percentage of `n` out of `of` (0 when `of` is 0). */
export function pctOf(n: number, of: number): number {
  return pct(n, of);
}

/** A tab or card whose data could not be read (review 29 m3). */
export const LOAD_FAILED = 'Kon de gegevens niet laden. Sluit het venster en probeer het opnieuw.';

/** The empty state of a tab or card. */
export function emptyHtml(text: string): string {
  return `<p class="ov-empty hint">${esc(text)}</p>`;
}

/** The "i" icon of an `.ov-note` (review 29 m6: was written out three times). */
export const NOTE_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5M12 8h.01"></path></svg>';

/**
 * The accent percentage of a heat-map cell for a share `k` (0..1) of the maximum: never
 * fully transparent, about 84 % at the maximum (board 45).
 */
export function heatTint(k: number): number {
  return Math.round(((24 + k * 190) / 255) * 100);
}

/** Points with their sign ("+0,3", "−0,5"), "0,0" for a sum of nothing (the PO and profile tables). */
export function signed(n: number): string {
  return signedPoints(n) || formatFixed(0);
}

/**
 * The students in the order the clicked table shows them, for Vorige/Volgende in the profile
 * (review 29 n7): the visible name buttons of the clicked tab pane, once each, unplaced students
 * included.
 */
export function peersInView<S>(
  from: Element,
  action: string,
  byId: (id: string) => S | undefined,
): S[] {
  const pane = from.closest('[role="tabpanel"]') ?? from.ownerDocument;
  const ids = [
    ...new Set(
      [...pane.querySelectorAll<HTMLElement>(`[data-action="${action}"]`)]
        .filter((b) => !b.closest('[hidden], .hidden'))
        .map((b) => b.dataset.id ?? ''),
    ),
  ];
  return ids.map(byId).filter((s): s is S => s !== undefined);
}
