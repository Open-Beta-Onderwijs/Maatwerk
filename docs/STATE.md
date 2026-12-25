<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.5 in progress)
Branch: `step/M5.5-eindtermen`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Current step: M5.5 Instellingen › Eindtermen

The branch starts at `f8929c15`, the head of `step/M5.4-data-model` (user, 2026-12-25: M5.5 starts while PR #36 of
M5.4 is open). The gate was green on that commit the same day, so there is no new baseline.

After the merge of PR #36: tag the merge commit `step-M5.4` and merge `origin/main` into this branch, no rebase.
Never push to the branch of M5.4 from here.

### Done

- Open point m8 of the review of M5.4: a removal looks up the use before the commit lock.

### Next action

The page itself: rules (`ui/src/domain/eindtermen-lijst.ts`), page and navigation per role, editing, loading and
copying, badges, the warning, then e2e, ARIA, catalogue, design spec and images.

### Waits for the user

- **The screens are not approved.** Three parts are in no mock and are built in the style of the existing windows:
  "Komt onder" when copying, "Bereidt voor op" and the warning before the save that makes 1.3 read-only. The user
  looks at the screens before the merge.
- Decisions 123-131 are choices of Claude that the user is being told about.
