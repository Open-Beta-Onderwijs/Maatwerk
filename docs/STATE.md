<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.4 finished, PR open)
Branch: `step/M5.4-data-model`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## Open questions

The provisional choices of M5.4, below.

## Next: M5.5 Instellingen › Eindtermen

M5.4 is finished: `docs/archive/M5/state/M5.4.md`, review `docs/reviews/M5.4.md`.

The user decided (2026-12-25) that M5.5 starts as soon as the PR of M5.4 is open, from the head of
`step/M5.4-data-model`, without waiting for the merge. After the merge of M5.4: tag the merge commit `step-M5.4` and merge
`origin/main` into the M5.5 branch, no rebase.

What the review left for M5.5 stands in `PLAN.md`, M5.5, "Open points".

**Provisional choices of M5.4** (not in the approved text; the user is asked on 2026-12-25, **not yet confirmed**):

- A save of a list that drops an id in use is refused (`edit_locked`). A place in a leerlijn counts as use.
- A loaded suggestion that is deleted counts as "not wanted", so its badge "Nieuw" stays away.
- A write is refused only for a structural problem that the file did not have yet. An `onder` or link that this version does not
  know never refuses a save.
- Splitting gl and tl also splits the leerlijnen; what is archived does not go along. A copy drops `bereidtVoorOp`, a split keeps it.
- A restored `school.json` gets the highest `minAppVersion` of the disk, the snapshots and what the data needs.
- The code of a new own vak has at most 40 characters.
- `periodes` or `onderwerpTelling` with a bad value: refused on a write, a warning in Gegevenscontrole. A question of type `mc`
  without `opties` is an error there.
- A hoofdstuk counts at its last periode. The counts per periode come with the admin's `school_usage`.
- The text and date of "Nieuw in deze versie" 1.5.0; the release notes follow in M5.11.
- From the review, new: after a split a link of before it (an id of gl) counts for tl too; copies between havo and vwo do not count
  for each other. Recommended: keep it so.
- "Kopieer onderwerpen van …" also takes another vak of the same sectie, for the onderbouw (review n7).
- `onderwerp_namen` leaves out an opdracht that the login may not open, instead of refusing the call (review m5).
- A list of tl after a split has the suggestions of gl as handled, so they are not "Nieuw" there (review m6).
- When `school.json` has no version any more and an exam or opdracht does not open, the restored one says 1.5.0 (review m2).
