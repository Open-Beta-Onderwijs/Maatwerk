<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (M5.12 finished, its PR open; the user's tests not done)
Branch: `step/M5.12-demo-docs-release`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

Current step: none. M5.12 was the last step of M5 (`docs/archive/M5/state/M5.12.md`, review `docs/reviews/M5.12.md`).

**Next actions,** in this order:

1. **The user's tests** on a copy of real data, before the merge: all below under "The user's tests", also two PCs in one folder.
2. **The date of the release:** in `ui/src/changelog/wat-is-nieuw.md` the 1.5.0 section says 25 december 2026, a placeholder. It becomes the real day of the
   release (M5 decision 199), as the last commit on this branch, before the merge. CI runs again after it.
3. The user merges the PR of M5.12 with a merge commit.
4. The release of 1.5.0 (`docs/release.md`, sections 3 and 4): a green `main` run on that commit, the tags `step-M5.12` and `v1.5.0` (the user says so), the
   draft, publishing by the user. M-DEMO-1 and 2 on the published demo and README.
5. `/milestone-closeout`, after the release.

## Open questions

- **"Nieuw in deze versie" 1.5.0** (review M5.12 n1): it does not say that the beheerder can fill in onderwerpen too, nor that a toets with more than 10 opgaven also
  makes 1.3 read-only. The release notes have both. Complete it, or leave it as approved?
- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/archive/M5/state/M5.12.md`, in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision
  153); section 4 of `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of `docs/notes/M5.10-numbers.md`.

## The user's tests

None is reported as done. In `docs/manual-test.md`:

- M5.7: M-TOE-12 to 15, and M-TOE-16 (last, on a fresh copy: 1.3 can only read after it).
- M5.8: M-TOE-17, M-OPD-12 to 14 (13 with M-TOE-16).
- M5.9: M-TOE-18 to 20, M-GRP-5.
- M5.10: M-LLN-1 to 10, M-TOE-21 and 22.
- M5.11: M-TOE-23 to 26, M-GRP-6, M-CARD-4 and 5, M-LLN-11.
- M5.12: M-TOE-27 and 28, M-EIN-1; two PCs: M-SYNC-8 and 9. After the release: M-DEMO-1 and 2.
