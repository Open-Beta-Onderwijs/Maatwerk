<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.7 started)
Branch: `step/M5.7-toets-bewerken`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

None yet.

## M5.7 Toets bewerken and Nieuwe toets

Plan: `PLAN.md` section 4, M5.7; decisions 58-62, 66, 67, 70, 72, 73. The branch starts at `91b7b849` (`main`, the
merge of PR #38, tag `step-M5.6`).

**Baseline** (2026-12-26): fmt, lint, typecheck and `npm test` rerun and green. Clippy, `cargo test` and e2e not rerun: the
tree is the same as `aff3ae24`, where the local gate and CI were green.

**Stop 1 is answered** (user, 2026-12-25, stop 1 of M5.4): `type` and `opties` as in `docs/reference/data-files-v3.md`, "Links and
settings" (M5 decisions 104-117). Anything beyond that text is a new question.

**Not approved:** the screens, the wording, the ARIA snapshots and Claude's own choices of this step.

### Done

- **a. Inventory** (2026-12-26): `docs/notes/M5.7-inventory.md`, 67 functions of today's windows.

- **b. Opgaven** (2026-12-26): `question-structure.ts`: opgaven that always count up, at most 20; split, merge, add,
  remove. An exam that skips an opgave stays as stored until the user changes its opgaven.
- **c. Question table** (2026-12-26): `toets-edit-vragen.ts` and `toets-edit-row.ts`: headings per opgave, Type with
  opties, the bar for several questions. A save that 1.3 cannot read asks first (`vraagVoor15`).

**Next action:** sub-task d, the tabs of Toets bewerken in `ui/src/modals/toets-edit.ts`.
