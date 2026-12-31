<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.3 halfway; M6.2 waits for stop 2)
Branch: `step/M6.3-toets-windows`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: M6.3, below. M6.2 is built and reviewed ([its STATE](archive/M6/state/M6.2.md), [review](reviews/M6.2.md)); PR 52 is open and waits for
stop 2. M6.1 is done ([its STATE](archive/M6/state/M6.1.md), [review](reviews/M6.1.md)), tag `step-M6.1`. M5 is released (1.5.0, 2026-12-28).

## M6.3 Toets windows and Scores invoeren

Plan: `PLAN.md`, "M6.3 Toets windows and Scores invoeren". The user decided on 2026-12-31 to start before the merge of M6.2.

**Based on the open PR 52** (`step/M6.2-rules-and-data` at 85996379). Nothing of M6.3 goes to that branch. After its merge: tag the merge commit `step-M6.2`,
merge `origin/main` into this branch, no rebase.

**Baseline** (2026-12-31): the full gate passed in M6.2 on the same code (7c5d046a, only docs after it). Here lint, typecheck and links ran: green.

**Halfway (2026-12-31): sub-tasks a to e are done.**

- **a** (d142b9b9): `showExamEditor` split into the `toets-edit-*` parts; no snapshot changed.
- **b, c, d** (58ffcaa1, one commit: they share the same parts): taxonomie, four cijferbepalingen, one mark or one per level, "Voldoende vanaf", the
  explanations, in Nieuwe toets, Toets bewerken and Poging toevoegen.
- **e** (9685f0b1): Groep toevoegen and Groep bewerken refuse a new mix outside decision 52 (`mixGeweigerd` in `domain/mix.ts`).

**The switch of decision 66:** `keuzesOpen()` in `ui/src/utils/beoordeling.ts`. Closed, unless the build has `MAATWERK_BEOORDELING=open` (never the demo;
the build number says so) or, in the mock build only, a test sets `window.__beoordelingOpen`. M6.4 opens it.

**e, how groepen are made:** by hand (refused when new, never when the groep has that mix already), "Groepen importeren" (one schoolsoort per row, so never
mixed), "Groepsindeling importeren" (only leerlingen). A new school year is an empty folder: nothing is copied, so a mixed class of klas 4 or higher has to be made
again there and is refused (decision 92). The wizard of M11 has to follow the same rule.

**Choices by Claude, to tell the user**

1. A toets that has a new kind while the choices are greyed shows it, locked, and keeps it; the letters of its questions can be changed.
2. While greyed, the default taxonomie of the sectie and the default "Havo en vwo apart" are not used.
3. The footer has a line per mark (board 157: one line). The Cesuur line also has "voldoende vanaf" (decision 56; not on the board).
4. "Apart" starts both levels with the values of the one mark. Goed and Fout per punt start at a tenth of the points, 2,0 when these are not known.
5. The taxonomie is locked for a poging and for "Alleen totaal". A damaged norm gives a message and has to be chosen again.
6. The warning of decision 79 comes at Opslaan, the one of decision 69 at the click.
7. The explanations are only on options that can be used; a greyed one says "Komt in een volgende versie".
8. With more than 20 opgaven the last one takes the rest of the questions.
9. The limits of the fields (5-95%, 1,0-10,0, 0,1-99) are typed in the UI, as for the N-term; a test compares them with `norm.rs`.
10. An empty groep with a mix that is not allowed cannot get another klas with that mix. Gymnasium next to Vwo is no new mix.

**New Dutch texts, to show the user:** in `domain/mix.ts` (`mixTekst`, title "Deze niveaus kunnen niet samen"), `modals/taxonomie-keuze.ts`,
`modals/norm-blok.ts`, `modals/toets-edit-opslaan.ts`, `domain/exam-info.ts` ("N vragen zonder niveau").

**ARIA snapshots changed, not approved by the user yet**

- `modal-toets-new`: the Cesuur fields are gone, Goed and Fout per punt are added (greyed), the N-term is in the group "Norm".
- `modal-toets-edit`: the same, with the choice Cijfers, "Voldoende vanaf" and a second line in the footer.
- `modal-herkansing`: Taxonomie (locked), Cijferbepaling, Cijfers and the norm block instead of the N-term field.

**Known, not done here:** at a window height of 860 px the norm block of Nieuwe toets starts below the fold (it scrolls); the text at "Puntentotaal"
still names the N-term; the cards of Toetsen follow in M6.4.

**Next action:** sub-task f, Scores invoeren.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## Open questions

- **Stop 2 of M6.2:** the user's OK on parts 1 and 2 of [M6.2-numbers.md](notes/M6.2-numbers.md); part 3 is approved (M6 decision 93). **No merge of PR 52
  before their explicit OK.**
- **Manual tests not run** (user, 2026-12-31): M-SYNC-8, M-SYNC-9, M-TOE-16, M-OPD-13, M-DEMO-1 and M-DEMO-2 (`docs/manual-test.md`). They stay open; the
  list is in the `ROADMAP.md` intake, "Manual tests not run".

## Still to tell the user

- **The planning of M7:** `FUTURE_PLAN.md`, decisions F7, F18 and the parts of F3, F11 and F15 marked "tell the user".
- **The planning of M8:** `FUTURE_PLAN.md`, decisions G4, G7, G16, G19, G21 and the parts of G9, G14, G20 and G22 marked "tell the user".
- **The planning of M9:** `FUTURE_PLAN.md`, decisions H3, H4, H6, H8, H9, H16, H19 to H25, the parts of H15 and H18 marked "tell the user".

Choices by Claude in M5 that the user saw only in part. All are built and released; a "no" becomes an intake item.

- **M5.9, the graphs of a groep:** [M5.9-numbers.md, part 1](archive/M5/notes/M5.9-numbers.md#choices-by-claude-tell-the-user), points 1 to 4.
- **M5.9, the tab Onderwerpen of the Toetsoverzicht:** the same file, part 2, "Choices by Claude"; and the measures of the slanted headings (M5
  decision 153: columns of 52 px and the height of the head).
- **M5.10, the leerlingprofiel and the rapport:** [M5.10-results-per-onderwerp.md, section 4](archive/M5/notes/M5.10-results-per-onderwerp.md#4-small-choices-by-claude-they-stand-after-rest-fine),
  and [M5.10-numbers.md](archive/M5/notes/M5.10-numbers.md), sections 4, 8, 11 and 12.
- **M5.12, the demo and the README:** [M5.12.md](archive/M5/state/M5.12.md), "Choices by Claude".
