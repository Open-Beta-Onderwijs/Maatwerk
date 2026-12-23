<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.4 started)
Branch: `step/M3.4-toetsen-groepen-nummering` (worktree `C:\Users\Matthias\git\maatwerk-M3.4`)

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

M3.3 is done, its PR (#27) is open: `docs/archive/M3/state/M3.3.md`, `docs/reviews/M3.3.md`. The user
tries its exe on a copy of real data before the merge.

## Step M3.4: Exams: groups, badge, numbering

Plan: `PLAN.md` section 4, "M3.4" (sub-tasks a-d, size M). Started from the M3.3 branch (user,
2026-12-23): the macOS CI job may not get a runner. After the merge of #27: tag `step-M3.3` on the
merge commit, push the tag, and merge `origin/main` into this branch (no rebase).

- [x] Start: `npm run knip` in `CLAUDE.md`, the cross-spawn update in the `ROADMAP.md` intake.
- [ ] a. Groepen row.
- [ ] b. Only the chosen groups count.
- [ ] c. The badge in two halves.
- [ ] Stop 1: `/numbers-diff`.

**Next action:** sub-task a.

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. Review M3.3 m3: what should happen to the RTTI-uitleg of an own vak whose code changes or that is
   removed (`ROADMAP.md` intake)?
2. Review M3.3 n2: must Groep bewerken ask for the missing vak on every save (`ROADMAP.md` intake)?
