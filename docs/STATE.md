<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-24 (M3.6: step finish)
Branch: `step/M3.6-categorieen`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`.

**Next:** the next step of `PLAN.md`, M3.7, after the user has merged the PR of M3.6; `/next-step` tags
`step-M3.6` first. Before the merge the user looks at the numbers (`docs/notes/M3.6-numbers.md`) and the
catalogue (`target/catalogue-M3.6/compare.html`, not in git): **neither is approved yet**. Re-recording three
ARIA snapshots is (user, 2026-12-24, M3 decision 111).

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

2, 3 and 4 are built in M3.6 and wait for the user before the merge.

1. (User, saved for M3.7) What looked wrong in the groups of `demo`? All 756 toetsen there have exactly the
   groups they were made for.
2. "Leerlingen zonder groep" is long for a vak that not everyone takes (natuurkunde in `school`: 217 of 533
   students). Limited to the jaarlagen of the sectie's vakken. **Built provisionally, awaits the user:** a
   jaarlaag in which the sectie has no groups is left out (not when it has no groups at all yet), and these
   headings start folded in klas 4-6. An opened one stays open (`uitgeklapt` next to `ingeklapt` in
   `session.json`); "Alles inklappen" does not count them as folded.
3. Provisional, to confirm with the catalogue:
   - a search opens every heading, and folding during a search is not remembered; "Wis filters" keeps folding;
   - the search on Leerlingen also finds the name of a group;
   - Vorige/Volgende in the profile walk through the students as shown, from the clicked card;
   - a student in both vakken of a combination (old data) counts in the first class; a toets of the other vak
     has an empty cell in the overview;
   - admin Groepen over all secties: jaarlaag, schoolsoort, sectie, vak, and the vak always in the heading;
   - the students counted in a heading are those of the groups shown (the mock counts all).
4. **Built provisionally, awaits the user:** the class of generated opdrachten is one of the exam's groups
   first, the rule of M3 decision 110. It shows in the list, the order and the file name, and in the heading of
   each opdracht. No golden changed.
