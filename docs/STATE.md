<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (planning: the roadmap after M5, and the new step M5.11)
Branch: `docs/M5.11-planning`, docs only, from `main` after the merge of M5.10 (PR #42, tag `step-M5.10`)

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of
  `docs/notes/M5.10-numbers.md`.
- **The user's tests** on a copy of real data (`docs/manual-test.md`): of M5.10 M-LLN-1 to 10, M-TOE-21 and 22; of M5.9 M-TOE-18 to 20 and M-GRP-5.
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## Next

**Next action (the user's):** merge `docs/M5.11-planning`. Then `/next-step` starts M5.11, Last changes before 1.5.0: the four changes of
M5 decision 176 and the "—" of decision 170 (M5 decision 178). The demo, the docs and the release are M5.12.

The planning of 2026-12-28 also set the milestones M7 to M15 in `ROADMAP.md` (M5 decisions 177 and 179 to 181). M5.10 is finished:
`docs/archive/M5/state/M5.10.md`, review `docs/reviews/M5.10.md`.
