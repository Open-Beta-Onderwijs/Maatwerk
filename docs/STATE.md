<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.2: sub-task a)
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

- [x] Stop 0 answered (user, 2026-12-25): decisions 78-82 in `PLAN.md`; the new wiskunde vmbo is in the
      intake of `ROADMAP.md`.
- [x] a. Generator `tools/eindtermen/examenprogramma.mjs` with its tables (`tabel.mjs`), patch file
      (`correcties.json`, still empty) and fixture tests; `assets/eindtermen/programmas.json`: 105
      programmes. The credit stands in Over Maatwerk, `THIRD_PARTY_LICENSES.md`, the notices and the
      licence rule.

**Next action:** sub-task b, the corrections and `docs/notes/M5.2-catalogue.md`.

## Open questions

None yet.
