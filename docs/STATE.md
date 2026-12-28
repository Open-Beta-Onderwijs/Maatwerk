<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-29 (M5 close-out)
Branch: `chore/M5-closeout`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: none. M5 is released (1.5.0, 2026-12-28) and closed out: the archive, the intake, the lessons and the fresh `PLAN.md` for M6 are in
the PR of `chore/M5-closeout`. The user merges it; the tag `closeout-M5` goes on the merge commit (the next `/next-step` sets it).

**Next action:** M6.1 Maintenance, with `/next-step`. Beside it, and before M6.2: the planning chat for M6 in Claude desktop. What it has to decide
is in `PLAN.md`, "M6.2 and further: to plan".

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M6 decision 39).
- **Not reported:** whether the user ran M-SYNC-8, M-SYNC-9, M-TOE-16 and M-OPD-13 (`docs/manual-test.md`). M-DEMO-1 and 2 are still to do. The list
  is in the `ROADMAP.md` intake, "Manual tests not run".

## Still to tell the user

Choices by Claude in M5 that the user saw only in part. All are built and released; a "no" becomes an intake item.

- **M5.9, the graphs of a groep:** [M5.9-numbers.md, part 1](archive/M5/notes/M5.9-numbers.md#choices-by-claude-tell-the-user), points 1 to 4.
- **M5.9, the tab Onderwerpen of the Toetsoverzicht:** the same file, part 2, "Choices by Claude"; and the measures of the slanted headings (M5
  decision 153: columns of 52 px and the height of the head).
- **M5.10, the leerlingprofiel and the rapport:** [M5.10-results-per-onderwerp.md, section 4](archive/M5/notes/M5.10-results-per-onderwerp.md#4-small-choices-by-claude-they-stand-after-rest-fine),
  and [M5.10-numbers.md](archive/M5/notes/M5.10-numbers.md), sections 4, 8, 11 and 12.
- **M5.12, the demo and the README:** [M5.12.md](archive/M5/state/M5.12.md), "Choices by Claude".
