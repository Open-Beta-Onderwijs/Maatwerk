<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.9 finished with review M1 fixed, PR open)
Branch: `step/M5.9-results-per-onderwerp`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **An archived onderwerp and a new one with the same name in the same list** (found while fixing review M1). The question, with options, is in
  `docs/archive/M5/state/M5.9.md`, "Open question". Nothing changed for it; it does not block the merge.
- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153).
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## Next: M5.10 Leerlingprofiel and rapport

**Next action** (user, 2026-12-27, M5 decision 154): once the PR of M5.9 is open, start M5.10 straight away on `step/M5.10-<slug>`, from the branch of M5.9. After the
user merges M5.9: tag the merge commit `step-M5.9` and merge `origin/main` into the new branch, no rebase.

M5.10 starts with a stop, the new numbers of the profile and the rapport. The order of the toetsen in the profile is in its section of `PLAN.md` (M5 decision 151). M5
decision 155 (an archived onderwerp of havo and vwo stays one) also counts for its numbers.

The user's tests of M5.9, before the merge, on a copy of real data: `docs/manual-test.md`, M-TOE-18, M-TOE-19, M-TOE-20 and M-GRP-5.

M5.9 is finished: `docs/archive/M5/state/M5.9.md`, review `docs/reviews/M5.9.md`.
