<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.10 is finished: PR to `main`)
Branch: `step/M5.10-profile-and-rapport`, with `main` after the merge of M5.9 (PR #41, tag `step-M5.9`)

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of
  `docs/notes/M5.10-numbers.md`.
- **For the planning step before M5.11** (the user said yes to all four on 2026-12-27, M5 decision 176; when each is built is decided there):
  1. The Toetsoverzicht and the rapport show the subdomeinen in the order of their code too, also for a toets of havo and vwo together. The golden
     `rapport-onderwerpen` then has to be looked at by the user again.
  2. For vmbo the SE average starts in klas 3 (`isUpperSchool`, `is_upper`); see `docs/archive/M5/state/M5.10.md`. Expected: no average that shows now changes,
     hidden ones appear. This comes from reading the code only, so check it with `/numbers-diff`.
  3. Archived onderwerpen with the same name in one list, none still offered, become one line (review M5.10 m2). Changes numbers in that rare case: show them first.
  4. One call in `maatwerk-grades` for the rapporten of all students at once (review M5.10 m1), without another number.
- **The user's tests** on a copy of real data (`docs/manual-test.md`): of M5.10 M-LLN-1 to 10, M-TOE-21 and 22; of M5.9 M-TOE-18 to 20 and M-GRP-5.
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## Next

**Next action (the user's):** merge the PR of M5.10. **M5.11 does not start yet** (M5 decision 174): the user first does some manual research, works on `ROADMAP.md` and says when. A planning step comes first, with the four changes above (decision 176). Then
`/next-step`, which first tags the merge commit `step-M5.10`.

M5.10 is finished: `docs/archive/M5/state/M5.10.md`, review `docs/reviews/M5.10.md`.
