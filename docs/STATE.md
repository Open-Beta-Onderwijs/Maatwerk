<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.2: Stop 1 answered, step-finish)
Branch: `step/M5.2-examenprogramma`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## Step M5.2 (2026-12-25, on `step/M5.2-examenprogramma`): Examenprogramma catalogue

Plan: `PLAN.md` section 4, "M5.2" (sub-tasks a-d, size L; M5 decisions 36, 40, 42, 43, 74).

Branched from `step/M5.1-maintenance` (`8a400b16`) before its merge. PR #33 (M5.1) is merged (user,
2026-12-25, `e769c71d`) and tagged `step-M5.1`; `origin/main` is merged into this branch, without content
changes. Nothing is left to do for M5.1.

Done:

- [x] Start: baseline green on `8a400b16` (fmt, clippy, cargo test per package, lint, typecheck,
      `npm test`).

- [x] Stop 0 answered (user, 2026-12-25): decisions 78-82 in `PLAN.md`; the new wiskunde vmbo is in the
      intake of `ROADMAP.md`.
- [x] a. Generator `tools/eindtermen/examenprogramma.mjs` with its tables (`tabel.mjs`), patch file
      (`correcties.json`) and fixture tests; `assets/eindtermen/programmas.json`: 105
      programmes. The credit stands in Over Maatwerk, `THIRD_PARTY_LICENSES.md`, the notices and the
      licence rule.
- [x] b. Check against the law text: 154 corrections in `correcties.json`, each with its basis; method,
      differences, doubtful vakcodes and vakken without a programme in `docs/notes/M5.2-catalogue.md`.
- [x] c. Core `eindtermen::catalogue`: the programme by the codes of a vak (not its key: natuurkunde has key
      `1023` and is `0173` in the vmbo), schoolsoort and examenjaar; `examenjaar` of a group; whether two
      schoolsoorten have the same programme. No command, no UI, nothing stored.

- [x] Stop 1 answered (user, 2026-12-25, on what `f5466d9f` holds): all approved, decisions 83-87 in `PLAN.md`.
      The other havo and vwo eindterm texts are compared in the yearly update (M5.3 d).

**Next action:** `/step-finish`. The user wants M5.3 to start as soon as the PR is open, before its merge.

## Open questions

None.
