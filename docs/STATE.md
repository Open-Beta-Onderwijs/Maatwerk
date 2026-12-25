<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.1: a-e done; M5 planned and checked, decisions 35-77)
Branch: `step/M5.1-maintenance`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## Step M5.1: Maintenance

Plan: `PLAN.md` section 4, "M5.1" (size S). Branched from `chore/M3-closeout` (`0a7f3ed8`) while its PR #32
was still in CI (user, 2026-12-24).

Baseline: the full local gate was green on `0a7f3ed8` on 2026-12-24; since then only documents changed.

- [x] a. cross-spawn 7.0.6 -> 7.1.2; `npm audit` is clean.
- [x] b. The draft release waits for the policy job (`needs` and `if`). Its first real run is the next `v*` tag.
- [x] c. The badge in Scores invoeren: in a dialog up to 1130 px wide the header buttons get a row of their own.
- [x] d. The flaky watcher test on macOS: the late event was of the test's own setup (`config.json`, written just
      before the watcher started). The app can report such a write once too; tell the user.
- [x] e. Less space between folded category headers (Leerlingen, Groepen, Toetsen): 6 px, 16 px above a new jaarlaag.
- [ ] `/step-finish`.

**Next action:** `/step-finish` (the user types it), after the tag and the merge below.

PR #32 is merged (`04deed43`). Still to do: tag its merge commit `closeout-M3`, push the tag, and merge `origin/main` into this
branch (no rebase). Do that before the PR of M5.1 is opened.

The planning chat of M5 is finished; its plan and the intake check are in `PLAN.md`.

## Open questions

None.
