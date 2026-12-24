<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-24 (M3.6: Stop 1)
Branch: `step/M3.6-categorieen`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`.

## Step M3.6 (2026-12-23): Categories, Leerlingen per group and verzamelkaarten

Plan: `PLAN.md` section 4, "M3.6" (size L). Started from `main` after the merge of #29; tag `step-M3.5`.

Baseline: lint, typecheck and `npm test` run here. The rest (fmt, clippy, cargo test, e2e) is taken over
from the CI of #29, which ran on the same code.

- [x] `school` fixture (M3 decision 106).
- [x] Combined vakken (M3 decision 109).
- [x] Rapport by the groups (M3 decision 108).
- [x] Group name and leeradvies on the rapport (M3 decision 110).
- [x] a. Category headings.
- [x] b. Leerlingen per group.
- [x] c. Verzamelkaarten over combinations.
- [ ] Stop 1: the numbers. The note is ready (`docs/notes/M3.6-numbers.md`); **not yet approved**.
- [ ] Stop 2: the look (catalogue before/after); **not yet approved**.
- [ ] d. `/step-finish`, and alongside the review the check for tests that no longer test anything because
      the 1.3 data model does not allow their premise, with the fixes (user, 2026-12-24; `PLAN.md` M3.6 d).
      None noted so far; nobody has looked for them yet.

The step does not wait at Stop 1 or Stop 2 (user, 2026-12-24). The numbers and the catalogue still need
the user's OK before the merge. Goldens, the data format and new grade functions wait for the user as before.

**Next action:** a new session goes straight on: the Stop 2 catalogue, the review and its fixes, the test
check with fixes, an exe for the user to test on a copy of the data, then the PR, watched until CI is green.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. (User, saved for M3.7) What looked wrong in the groups of `demo`? All 756 toetsen there have exactly the
   groups they were made for.
2. The ARIA snapshots `exam-menu`, `user-menu-teacher` and `user-menu-admin` show the lists with the new
   headings behind their menu. They are not in the plan's list of views, so they are not updated and fail in
   e2e and CI; CI cannot get green, nor reach the Rust tests, before they are. Recommendation: update them.
3. "Leerlingen zonder groep" is long for a vak that not everyone takes (natuurkunde in `school`: 217 of 533
   students). Limited to the jaarlagen of the sectie's vakken. **Built provisionally, awaits the user:** a
   jaarlaag in which the sectie has no groups is left out (not when it has no groups at all yet), and these
   headings start folded in klas 4-6. An opened one stays open (`uitgeklapt` next to `ingeklapt` in
   `session.json`); "Alles inklappen" does not count them as folded.
4. Provisional, to confirm at Stop 2:
   - a search opens every heading, and folding during a search is not remembered; "Wis filters" keeps folding;
   - the search on Leerlingen also finds the name of a group;
   - Vorige/Volgende in the profile walk through the students as shown, from the clicked card;
   - a student in both vakken of a combination (old data) counts in the first class; a toets of the other vak
     has an empty cell in the overview;
   - admin Groepen over all secties: jaarlaag, schoolsoort, sectie, vak, and the vak always in the heading;
   - the students counted in a heading are those of the groups shown (the mock counts all).
5. **Built provisionally, awaits the user:** the class of generated opdrachten is one of the exam's groups
   first, the rule of M3 decision 110. It shows in the list, the order and the file name, and in the heading of
   each opdracht. No golden changed.
