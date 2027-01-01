<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.3 done, PR 53 open)
Branch: `step/M6.3-toets-windows`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1 and M6.2 are done, merged and tagged (`step-M6.1`, `step-M6.2`; [STATE of M6.1](archive/M6/state/M6.1.md), [of M6.2](archive/M6/state/M6.2.md)).
M5 is released (1.5.0, 2026-12-28).

## M6.3, waits for the user

Built and reviewed: [its STATE](archive/M6/state/M6.3.md), [review](reviews/M6.3.md). **Pull request:** [53](https://github.com/Open-Beta-Onderwijs/Maatwerk/pull/53), base `main`;
its text lists what is not approved. Check the CI there.

**CI on Linux failed once** (`dialog.spec.ts`, "labels in a row share one top"): in a wide desktop font "Cijfers" went to a line under "Cijferbepaling" in Toets bewerken.
Fixed in `toetsen.css`: the space inside those buttons gives way instead. Nothing changes with the Windows font. The exe files are from before this fix.

**Work stops here for tonight (user, 2026-12-31).** M6.4 does not start by itself.

**Next action:** the user merges PR 53. Then tag the merge commit `step-M6.3` (`/next-step` does it), and start M6.4 only when the user says so.

**Not yet approved by the user.** The lists are in the [STATE of M6.3](archive/M6/state/M6.3.md):

- the choices 1 to 9 (toets windows) and 10 to 18 (Scores invoeren, the label);
- the Dutch texts under "Dutch texts not yet approved";
- the images of Scores invoeren (sheets 8 to 13) and the new sheets 1, 3 and 5 with the label "N-term";
- the new ARIA snapshot `norm-twee-cijfers` (the bar of the norm).

**Manual tests to do:** M-TOE-34 to M-TOE-36 and M-GRP-7 with the normal build; M-TOE-37 with the open one.

**The exe files** (`target/release/`, not in git): `maatwerk.exe` is the normal build, with the new choices greyed; `maatwerk-M6.3-open.exe` has them
**open**; `maatwerk-M6.2.exe` is the build of before this step. The open build raises the minimum version of a data folder at the first save of a new kind
of toets: only for a copy or a synthetic folder.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## Open questions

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
