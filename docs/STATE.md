<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (M5 close-out, on the way to its two stops)
Branch: `chore/M5-closeout`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: none. M5 is released: 1.5.0 on 2026-12-28, tags `v1.5.0` and `step-M5.12` on `a3122d5f`. The user tested the exe of M5.12 on a
copy of real data: OK (M5 decision 203); the archived STATE of M5.12 still says "not done".

The M5 close-out (`docs/process/milestone-closeout.md`):

- [x] 1. Precondition.
- [x] 2. Archive.
- [ ] 3. Backlog: what M5 finished is out of the `ROADMAP.md` intake, three small items are in. **Stop:** the user goes through the open ones.
- [ ] 4. Lessons: ten proposals are ready, none is applied. **Stop:** the user picks.
- [x] 5. Size check: `CLAUDE.md` 129 lines, this file under 60, each rule file at most 33.
- [ ] 6. Next milestone (M6): the fresh `PLAN.md`. 7. GitHub. 8. Gate and PR.

**Next action:** the user's answers on the intake and the lessons; apply them, then section 6. The branch has no `PLAN.md` until section 6: do not
merge it before that. M6 is not planned yet: its planning chat comes first or beside a maintenance step.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/archive/M5/state/M5.12.md`, in `docs/archive/M5/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision
  153); section 4 of `docs/archive/M5/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of `docs/archive/M5/notes/M5.10-numbers.md`.

## Manual tests of M5

The user reported "Tests are OK" without a list (M5 decision 203), so which of these were run is not known. In `docs/manual-test.md`:

- M5.7: M-TOE-12 to 15, and M-TOE-16 (last, on a fresh copy: 1.3 can only read after it).
- M5.8: M-TOE-17, M-OPD-12 to 14 (13 with M-TOE-16).
- M5.9: M-TOE-18 to 20, M-GRP-5.
- M5.10: M-LLN-1 to 10, M-TOE-21 and 22.
- M5.11: M-TOE-23 to 26, M-GRP-6, M-CARD-4 and 5, M-LLN-11.
- M5.12: M-TOE-27 and 28, M-EIN-1; two PCs: M-SYNC-8 and 9. Since the release also M-DEMO-1 and 2.
