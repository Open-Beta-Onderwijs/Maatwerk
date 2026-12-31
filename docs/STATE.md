<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.1: a to l done)
Branch: `step/M6.1-maintenance`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: M6.1 (below). M5 is released (1.5.0, 2026-12-28) and closed out (tag `closeout-M5`). M6.2 starts with stop 1, the rules and the data format.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## M6.1 Maintenance

Plan: `PLAN.md`, M6.1; decisions 41, 43, 46. Branch from `main` at 0c7a2a1f.

**Decided by the user** (2026-12-31)

- M6.1 may start. Sub-task g may change the free text `description` in the three goldens `tests/golden/logic/onderwerpen*.json`, no value.
- The second half (i to l, the reviewer, step-finish and opening the PR) follows straight away once the orchestrator has posted the images of the first
  half in the chat, without waiting for an OK. That is no approval of the images, the snapshots or the provisional choices.

**Done**

- The start. Baseline on 0c7a2a1f green: fmt, clippy, the Rust tests per package, lint, typecheck, `npm test`.
- **a** (08567ce9, 6522f36c): the dashed lines of the RTTI-verloop stop at every percentage in their way.
- **b** (be260907, a04d106f, 04d1e6f7): "1 punt", and the same for other counts of one; the README images `rtti-analyse` and `vraaganalyse`.
- **c** (9067fa7f): the tooltip of an overwritten grade in the Toetsoverzicht, and in Scores invoeren for the cell of the arrow keys.
- **d** (4ab5ccca): toasts stand above the buttons of a window and above the save bar of Instellingen.
- **e** (cebf3b97): the school year turns over at midnight on the PC.
- **f** (23e082dc, b8e38cb5): the menu and the tabs of Instellingen wait for Opslaan; the flag `needsFolder` for the demo. "Quitting drops unsaved
  Instellingen" is struck: checked in the real app (the perf build of this branch, a synthetic folder, the real close of the window).
- **g** (4ec8d098, 387bf8c3): `school.json` once per list; the notes of M5 by file name. In the three goldens only `description` changed.
- **h** (5ffa904a): zbus 5.19.2 and zvariant 5.15.2; the rest stays, the reasons are in the `ROADMAP.md` intake, "Dependencies".
- **i:** `maatwerk-cli encrypt` writes version 5 for a folder with vakken (it looked at `school.json` after sealing it, and found none);
  `measure.mjs` finds the login tiles; new: `tools/perf/folder.mjs`, `--profielen` and `--letter`; the perf build has its own identifier.
- **j:** measured on a folder of 6328 files (`docs/perf.md`, "Onderwerpen and combinations"). The tab Onderwerpen went from 148 to 36 ms: one collator
  in place of `localeCompare`. In the intake: the first visit of Opdrachten and of Instellingen; M3.3 m4 is a parked note now, with its numbers.
- **k:** the older review minors in 129 lines (some hold several points): 20 kept (2 new parked notes, 18 were on a list already), 82 dropped as
  done and 27 as accepted (`docs/notes/M6.1-old-minors.md`).
- **l:** `docs/manual-test.md`: M-TOE-29 to 32 and M-BEH-5.
- 4b67cd57 repairs `npm run typecheck`, which failed from be260907 on (a new test reached a build constant).

**Approved by the user** (2026-12-31, relayed by the orchestrator; only what is listed here, a later change needs a new OK)

- The images before and after of a to d, and the two README images `rtti-analyse` and `vraaganalyse`, as posted.
- The ARIA snapshot `modal-overzicht-vraaganalyse`: "II7 1 punten" became "II7 1 punt", nothing else.
- Choices 1 to 6:
  1. a: the line is cut around a percentage (no halo, no moved labels). With less than about 40 px per toets a flat piece of line disappears.
  2. b: the singular also in lists, filters and messages ("1 opdracht van 8").
  3. c: the tooltip in the Toetsoverzicht leaves out how to change the grade, and Tab stops at overwritten grades.
  4. c: the tooltip by keyboard in Scores invoeren stays until the pointer moves or another cell is selected.
  5. d: all toasts move up above the buttons, not only errors.
  6. f: leaving waits for the save at most 8 seconds, then it asks as before; a failed save asks too.

**Choices of the second half, by Claude, not yet approved**

1. i: the perf build has its own identifier (`nl.openbetaonderwijs.maatwerk.perf`), so its own settings folder.
2. i: `tools/perf/folder.mjs` and the options `--profielen` and `--letter` of `measure.mjs`, to measure this again later.
3. j: M3.3 m4 (a change of vakken reads the years three times) is a parked note, not a fix: 0,2 s and 0,4 s, a few times a year.
4. j: the first visit of Opdrachten and of Instellingen is an intake item, not a fix.

**Gotchas**

- `target/release/maatwerk.exe` is still that of 1.5.0.
- In a folder of `maatwerk-cli encrypt` every file counts as changed outside Maatwerk (a red toast after the login).
- The perf exe has its own settings folder now (`nl.openbetaonderwijs.maatwerk.perf`), so a measurement no longer touches this PC's own Maatwerk.

**Next action:** `/step-finish`: the gate, the reviewer, the PR.

## Open questions

- **A student in two groepen of one toets** (found in M6.1, an older bug): the two rows in Scores invoeren do not follow each other, and an input over a
  stale value is not saved. `ROADMAP.md` intake, "Robustness and performance". It touches grade numbers (`berekend`), so: fix it in M6.3, or earlier?
- **Manual tests not run** (user, 2026-12-31): M-SYNC-8, M-SYNC-9, M-TOE-16, M-OPD-13, M-DEMO-1 and M-DEMO-2 (`docs/manual-test.md`). They stay open; the
  list is in the `ROADMAP.md` intake, "Manual tests not run".

## Still to tell the user

- **The planning of M7:** `FUTURE_PLAN.md`, decisions F7, F18 and the parts of F3, F11 and F15 marked "tell the user".
- **The planning of M8:** `FUTURE_PLAN.md`, decisions G4, G7, G16, G19, G21 and the parts of G9, G14, G20 and G22 marked "tell the user".
- **The planning of M9:** `FUTURE_PLAN.md`, decisions H3, H4, H6, H8, H9, H16, H19 to H25, the parts of H15 and H18 marked "tell the user".

Choices by Claude in M5 that the user saw only in part. All are built and released; a "no" becomes an intake item.

- **M5.9, the graphs of a groep:** [M5.9-numbers.md, part 1](archive/M5/notes/M5.9-numbers.md#choices-by-claude-tell-the-user), points 1 to 4.
- **M5.9, the tab Onderwerpen of the Toetsoverzicht:** the same file, part 2, "Choices by Claude"; and the measures of the slanted headings (M5
  decision 153: columns of 52 px and the height of the head).
- **M5.10, the leerlingprofiel and the rapport:** [M5.10-results-per-onderwerp.md, section 4](archive/M5/notes/M5.10-results-per-onderwerp.md#4-small-choices-by-claude-they-stand-after-rest-fine),
  and [M5.10-numbers.md](archive/M5/notes/M5.10-numbers.md), sections 4, 8, 11 and 12.
- **M5.12, the demo and the README:** [M5.12.md](archive/M5/state/M5.12.md), "Choices by Claude".
