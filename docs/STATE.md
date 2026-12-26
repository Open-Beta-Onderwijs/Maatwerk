<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.8 waits for its merge; M5.9 not started, only its decisions are noted)
Branch: `step/M5.9-results-per-onderwerp`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Waiting for the user

- **PR #40 (M5.8)**, head `5fba07e4`: the user tests, then merges. On a copy of real data: M-TOE-17, M-OPD-12 and M-OPD-14
  (`docs/manual-test.md`); last, on a fresh copy with a 1.3 app next to it, M-TOE-16 and M-OPD-13. Not measured: how fast the tab Opdrachten
  opens on a large folder. The exe is `target/release/maatwerk.exe` (built 2026-12-27 00:08 from `5fba07e4`): no new release build
  over it before the user has tested.
- The CI of PR #40 was still running when this was written: check the result before anything else.
- The result of the user's test of M5.7 on real data (M-TOE-12 to 16) is not known; the user merged it.

## M5.9 Results per onderwerp in the Toetsoverzicht

Plan: `PLAN.md` section 4, M5.9; decisions 51, 52, 54-56, 75, 142, 143. Nothing is built yet.

**The branch starts from the open PR #40** (M5.8), at `5fba07e4`, not from `main`, and has only a commit of documents. After the merge of
that PR: tag the merge commit `step-M5.8`, push the tag, merge `origin/main` into this branch, no rebase.

**What the user decided** (2026-12-27):

- All choices of M5.8 stay (`docs/archive/M5/state/M5.8.md`). The smaller choices of M5.7 were told on 2026-12-26 with "no reply means they
  stay"; there was no reply on them.
- Decision 142: the rule for the RTTI-verloop in the Toetsoverzicht. It can be built at once: a failing test first, then `/numbers-diff`.
- Decision 143: the example and the base rules of the results per onderwerp.
- M5.9 may run up to an open PR. **M5.10 does not start** without a new word of the user.

**Not approved, so do not build it yet:** the special cases of stop 1, and with them every change of `maatwerk-grades`. The numbers need
the user's OK before the merge (stop 2).

**Next action:** `/remote-session` in a fresh session (user, 2026-12-27). Check PR #40 and its CI. Then: (1) the proposal of stop 1 with worked
examples for the special cases (three onderwerpen, two in one subdomein, a combined exam, a question of a havo/vwo class with ids of two
lists, a question without an onderwerp, rounding), for the user to approve; (2) meanwhile what does not depend on it, the RTTI-verloop first.
