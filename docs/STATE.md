<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.4: PR open)
Branch: `step/M3.4-toetsen-groepen-nummering`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

**Current step:** none. M3.4 (Exams: groups, badge, numbering) is built and reviewed, its PR is open;
stop 2 waits for the user (question 1). What was done: `docs/archive/M3/state/M3.4.md`; the review:
`docs/reviews/M3.4.md`.

**Next action:** the user answers the open questions, tries `target\release\maatwerk.exe` on a copy of
real data (`docs/manual-test.md`, "Setup") and merges the PR. Something wrong: fix it on this branch
first. Next: the next step of `PLAN.md`, M3.5, with `/next-step` (it tags `step-M3.4`).

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. Stop 2 of M3.4, before the merge: is the look OK? Open `target/catalogue-M3.4/compare.html`.
2. Review M3.4 M2: must the class numbers in the rapport (class result per question, top 10/20,
   histogram) follow the groups of the exam too? Before/after table in `docs/reviews/M3.4.md`;
   recommended: yes.
