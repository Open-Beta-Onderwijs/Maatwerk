<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.5 in progress)
Branch: `step/M5.5-eindtermen`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Current step: M5.5 Instellingen › Eindtermen

The branch starts at `f8929c15`, the head of `step/M5.4-data-model`. The gate was green on that commit the same day,
so there is no new baseline. PR #36 (M5.4) is merged as `2b690d0d` and tagged `step-M5.4`; `origin/main` is merged into
this branch (`a2d6852b`, no file changed).

**Today (user, 2026-12-25, evening):** M5.5 runs on through `/step-finish` to an open PR, then everything stops; M5.6 is
not started. CI of that PR is watched and failed jobs are rerun. The user looks at the screens and goes on on
2026-12-26.

### Done

- Open point m8 of the review of M5.4: a removal looks up the use before the commit lock.
- The page: rules in `ui/src/domain/eindtermen-lijst.ts`, page in `ui/src/screens/instellingen/eindtermen.ts` and
  `eindtermen-kaarten.ts`, windows in `ui/src/modals/eindtermen/`, saves in `ui/src/store/eindtermen.ts`. Admin
  (every sectie), voorzitter and secretaris change; a docent has the Instellingen tab with only this page, to read;
  a gast has none. e2e: `ui/e2e/eindtermen.spec.ts`.
- The top bar: a step between "no wordmark" and "icons only" with the tabs closer together, so a docent keeps all
  seven names at 960 px.

- ARIA snapshots, CSP walkthrough and catalogue section `eindtermen` (`ui/e2e/eindtermen-seed.ts`); design spec 4.21.

### Next action

The build is complete. `/step-finish` (gate, reviewer, PR), by another agent; no merge. The user looks at the screens on
the PR.

### Waits for the user

- **The screens are not approved.** Three parts are in no mock and are built in the style of the existing windows:
  "Komt onder" when copying, "Bereidt voor op" and the question before the save that makes older apps read-only.
- The ARIA diffs of `admin-instellingen-*` and `user-menu-teacher`: the new menu item and tab (and two menu items of M3
  that were not in seven of the files).

### Provisional choices

- The wording of the question before the first save, and Annuleren as the default there.
- One "Bereidt voor op" per onderwerp on screen; the format takes more, and what a list has is kept.
- A docent sees "Vervalt" but not new suggestions, which only the sectiebestuur can handle.
- No screen yet to split a list that gl and tl share, nor to get an onderwerp back from the archive.
- The use of an onderwerp shows numbers; names of opdrachten and toetsvragen come with M5.8. The card "Toetsvragen met
  meer onderwerpen" of the mock is M5.9's.
- The tabs of the top bar closer together before their names go.

### Gotchas

- Playwright's ARIA match is partial: an extra tab or menu item does not fail an old snapshot. The other pages of a docent
  have no "Instellingen" tab in their file and are not re-recorded.
- In e2e a seeded `school.json` with a newer `minAppVersion` goes last: the mock refuses the files after it.
