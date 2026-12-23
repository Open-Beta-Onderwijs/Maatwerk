<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.3: PR open)
Branch: `step/M3.3-instellingen-vakken-secties`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

**Current step:** none. M3.3 (Instellingen and login for vakken and secties) is done, its PR is open.
What was done: `docs/archive/M3/state/M3.3.md`; the review: `docs/reviews/M3.3.md`.

**Next action:** the user tries `target\release\maatwerk.exe` on a copy of real data
(`docs/manual-test.md`, "Setup") and merges the PR. Something wrong: fix it on this branch first.
After the merge: `/next-step` for the next step of `PLAN.md`, M3.4 (it tags `step-M3.3`).

At the start of M3.4 (user, 2026-12-23), before its sub-tasks:

1. Add `npm run knip` to the command list in `CLAUDE.md`, so that the local gate matches CI.
2. Put the `cross-spawn` update on the `ROADMAP.md` intake: development-only, 7.0.0-7.1.0,
   GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f; a fix is available through
   `npm audit fix`.

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. Review M3.3 m3: what should happen to the RTTI-uitleg of an own vak whose code changes or that is
   removed (`ROADMAP.md` intake)?
2. Review M3.3 n2: must Groep bewerken ask for the missing vak on every save (`ROADMAP.md` intake)?
