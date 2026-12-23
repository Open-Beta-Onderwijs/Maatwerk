<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.4 started)
Branch: `step/M3.4-toetsen-groepen-nummering` (worktree `C:\Users\Matthias\git\maatwerk-M3.4`)

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

M3.3 is merged (PR #27, 2026-12-23, tag `step-M3.3`): `docs/archive/M3/state/M3.3.md`,
`docs/reviews/M3.3.md`.

## Step M3.4: Exams: groups, badge, numbering

Plan: `PLAN.md` section 4, "M3.4" (sub-tasks a-d, size M). Started from the M3.3 branch (user,
2026-12-23); `origin/main` with the merge of #27 is merged in.

- [x] Start: `npm run knip` in `CLAUDE.md`, the cross-spawn update in the `ROADMAP.md` intake.
- [x] a. Groepen row.
- [x] Review M3.3 m3 and n2, answered by the user (M3 decisions 96, 97).
- [x] b. Only the chosen groups count.
- [x] c. The badge in two halves.
- [x] Stop 1 (user, 2026-12-23): the numbers are OK (`docs/notes/M3.4-numbers.md`, M3 decision 98), and
      so are the choices built on the way (M3 decisions 99, 100).
- [ ] Stop 2: catalogue before/after in `target/catalogue-M3.4/compare.html`, awaiting the user's OK,
      which comes before the merge.
- [ ] d. `/step-finish`.

**Next action:** `/step-finish`; the user asked not to wait for stop 2 first (2026-12-23).

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. Stop 2 of M3.4: is the look OK? The user looks at the catalogue before the merge.
