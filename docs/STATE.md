<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (M5.11 finished, its PR open)
Branch: `step/M5.11-last-changes`, from `main` after the merge of the planning (PR #43, no tag)

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of
  `docs/notes/M5.10-numbers.md`.
- **For the user, from the review of M5.11** (`docs/notes/M5.11-numbers.md`, "Found in the review"): the place of three archived onderwerpen of which the first two have the same
  place (m1), and the row "Examendossier (SE)" in the leerlingprofiel of a vmbo klas 3 (m3, not approved yet).
- **The user's tests** on a copy of real data (`docs/manual-test.md`): of M5.11 M-TOE-23 to 26, M-GRP-6, M-CARD-4 and 5, M-LLN-11; of M5.10 M-LLN-1 to 10, M-TOE-21 and 22; of M5.9 M-TOE-18 to 20 and M-GRP-5.
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## Next

The next step of `PLAN.md`: M5.12 Demo, docs and release 1.5.0, after the merge of M5.11.

M5.11 is finished: `docs/archive/M5/state/M5.11.md`, review `docs/reviews/M5.11.md`.
