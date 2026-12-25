<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.3 started; decisions up to 88)
Branch: `step/M5.3-onderwerpen`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## M5.3 Suggested onderwerpen and the yearly update

Plan: `PLAN.md`, section M5.3. The branch starts from `1805da9b`, the head of `step/M5.2-examenprogramma`, whose PR #34
is still open (user, 2026-12-25). After its merge: the merge commit gets the tag `step-M5.2`, and `origin/main` is merged
into this branch, no rebase. No new baseline gate: the full gate was green on `1805da9b` the same day.

**Done:**

- [x] The law text of the 18 vwo programmes (decision 88): 531 eindtermen compared in both directions, CE/SE read again. 39
      corrections (204 in all), **provisional: not approved by the user yet**. List: `docs/notes/M5.2-catalogue.md`, "The 18 vwo
      programmes of M5.3".

**Next action:** Stop 0, the copyright of the syllabi: the user answers. Until then: no sub-task a, and no content of a
syllabus, nor a name derived from it, in a commit.

## Open questions

1. M5.2: the review changed content of the catalogue after the user's approval; the law text settles each change. The list
   is in `docs/notes/M5.2-catalogue.md`, "Changed after the approval". Recommendation: agree.
2. M5.3: the 39 corrections of the 18 vwo programmes. Recommendation: approve.
3. M5.3: the same errors in havo (Nederlands, Engels, Frans, Duits, maatschappijleer, kunst (algemeen), lichamelijke
   opvoeding) are not corrected, because the havo was not compared. Recommendation: correct these too, now.
4. M5.3: informatica has a choice of keuzethema's (G-R) that the catalogue does not mark (`keuze`). Recommendation: mark
   them, havo and vwo.
