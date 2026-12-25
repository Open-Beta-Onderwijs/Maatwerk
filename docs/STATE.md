<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.2 started, waiting at Stop 0)
Branch: `step/M5.2-examenprogramma`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## Step M5.2 (2026-12-25, on `step/M5.2-examenprogramma`): Examenprogramma catalogue

Plan: `PLAN.md` section 4, "M5.2" (sub-tasks a-d, size L; M5 decisions 36, 40, 42, 43, 74).

Branched from `step/M5.1-maintenance` (`8a400b16`), not from `main`: PR #33 (M5.1) is still open and the
user chose to continue (2026-12-25). After its merge, before anything else:

1. tag the merge commit on `origin/main` as `step-M5.1` and push that tag;
2. merge `origin/main` into this branch (no rebase).

Done:

- [x] Start: baseline green on `8a400b16` (fmt, clippy, cargo test per package, lint, typecheck,
      `npm test`).

**Next action:** Stop 0. Nothing from the dataset, no generator output and no attribution text goes into
the repo before the user has answered it. Then sub-task a.

## Open questions

1. Stop 0 (licence): under which terms the examenprogramma's ship, from which source (SLO's dataset or
   the law text), and with which attribution. Not answered yet.
