# Step 50: filter inventory (sub-task 1, 2026-12-07)

The filters as they are at the start of step 50 (`step-49` head), input for the design round.

## What a "chip" is today

One shared bar `#filter-bar` (`ui/index.html`) that `shell/filter-bar.ts` moves into
`#filter-row-<screen>` on every navigation. Each chip is a pill button (`.filter-btn`,
`styles/controls.css`) that opens a **popover** of option buttons with "Alles" / "Niets". So
changing a filter takes two clicks and the options are hidden until opened. Observaties has one
extra chip, the toetstype (`components/choice-chip.ts`).

## Groups

| Group (button label)                 | Options                                                              | Choice                     | Default |
| ------------------------------------ | -------------------------------------------------------------------- | -------------------------- | ------- |
| Vak (admin only)                     | 4 fixed: Biologie, Natuurkunde, Scheikunde, Wiskunde                 | single, click again clears | all     |
| Schoolsoort                          | from `school.json`, usually 2-4                                      | multi, Alles/Niets         | all     |
| Jaarlaag                             | Klas 1-6; for wi Onderbouw, Wiskunde A-D                             | multi, Alles/Niets         | all     |
| Klas (wi only)                       | Klas 1-6                                                             | multi, Alles/Niets         | all     |
| Observatie (Opdrachten)              | data: observaties matching schoolsoort + jaarlaag, icon + name; many | multi, scrolls at 320 px   | all     |
| Eigen (teacher, not gast)            | one toggle, label per tab ("Alle / Eigen toetsen")                   | boolean                    | off     |
| Toetstype (Observaties, choice-chip) | Alle toetstypes, Toets, PO                                           | single                     | Alle    |

## Per tab

| Tab                 | Groups                                                                               | Other controls                                   |
| ------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Leerlingen          | Schoolsoort, Jaarlaag, (Klas), Eigen; admin's Vak chip shown disabled                | search `#student-search`, Schooljaar select      |
| Groepen             | Vak (admin), Schoolsoort, Jaarlaag, (Klas), Eigen                                    | Schooljaar select                                |
| Toetsen (teacher)   | Schoolsoort, Jaarlaag, (Klas), Eigen                                                 | Schooljaar select; toetstype legend (no filter)  |
| Rubrics (teacher)   | Schoolsoort, Jaarlaag, (Klas)                                                        | -                                                |
| Observaties (tchr.) | Toetstype, Schoolsoort, Jaarlaag, (Klas), Eigen                                      | count "N observaties"                            |
| Opdrachten          | Vak (admin), Schoolsoort, Jaarlaag, (Klas), Observatie                               | count "N opdrachten"; preview panel (right half) |
| Gebruikers (admin)  | none shown, **but** `getAdminSubjectFilter()` still filters the list (gebruikers.ts) | -                                                |
| Instellingen        | none                                                                                 | -                                                |

## State and memory

- One `state` object in `filter-bar.ts`, shared by every tab. Screens pull through getters at
  render time; a change calls `rerenderActive()`. The popover DOM is the only writer (no setter).
- Schoolsoorten, jaarlagen, klassen and Eigen are saved per user on this PC (session file
  `filtersByUser[userId]`), written on every change, loaded at login.
- Admin vak and Observatie selection: module state, reset at login/logout. Toetstype: module
  singleton, not saved, **not reset at logout**.
- Schooljaar select (Leerlingen, Groepen, Toetsen) is the user's `activeYear`; Leerlingen keeps
  its search text in `leerlingenState`.
- wi filter logic is repeated in leerlingen.ts, groepen.ts, toetsen.ts, observaties/filter.ts.

## Layout

- `.filter-row` sits in the sticky `.screen-head` (below the top bar), full-bleed strip. The bar
  does not wrap (Toetsen's row does); chips max 260 px with ellipsis. No media query or JS width
  logic for filters (`topbar-fit.ts` only shrinks the nav tabs).
- `#app` max-width 1400 px, 24 px padding; card grid `.igrid` 3 columns.
- Opdrachten preview: sticky right half (`calc(50% - 18px)`), top measured from `.screen-head`;
  cards drop to 2 columns in the left half. Observaties has no preview.
- App minimum window 900 x 600.

## Tests touching filters

e2e: `item-cards.spec.ts` (7 lines), `shell.spec.ts` (6), `quirks.spec.ts` (3), `rubrics.spec.ts`
(3), `perceived-speed.spec.ts` (2). Selectors `#btn-filter-*`, `#pop-*-toggles`, `#pop-*-alles`,
`#pop-*-niets`. Visual: the `screen-*` and `admin-*` views in `e2e/views.ts` (1280 x 2000).

## Accessibility today

Bar buttons: no `type`, `aria-expanded` or `aria-haspopup`; option state only as a `.selected`
class (no `aria-pressed`); no Escape, no focus return; outside click closes. The choice-chip does
it right (radiogroup, Escape, focus return).
