# Claude Code prompt: step 50 after the design round

The prompt the user gives Claude Code to continue step 50 (PLAN-2 step 50.3 onwards) after the
Claude Design round of 2026-12-07. The text between the lines is pasted as is.

---

Read CLAUDE.md, PLAN-2.md sections 1-3 and docs/STATE.md, then the step 50 section of PLAN-2.md.

The step 50 design round is done (sub-task 2). The result is in the repo, uncommitted, on branch
`step/50-filter-sidebar`:

- `docs/phase-2/design/step-50-filters.md`: the spec (source of truth; it wins over the mocks);
- `docs/phase-2/design/mocks/Filter*.dc.html`: the boards 81-87; `FilterGekozen` (87) is the
  chosen design, `FilterScherm` (86) the building block whose `renderVals()` holds the layout
  arithmetic and the selection rules; 81-85 are the variants (history);
- `docs/phase-2/design/README.md`: board row 81-87 and pointers in 3.2 and 3.6.

My choices (2026-12-07): variant A everywhere; a new switch "Compacte weergave" in the user menu
that for now only tightens the sidebar spacing; "Wis filters" turns every option back **on**
(show everything); Opdrachten with the preview open folds the sidebar into "Filters (n)"; below
1200 px a drawer that applies changes at once; Leerlingen' search field moves to the title row
when narrow; Gebruikers gets a sidebar with only the Vak group; keyboard as board 85.

Do this:

1. Check the design files (prettier, links), record my choices as new decisions in PLAN-2.md
   section 1 (next free numbers after 142; one for the sidebar design, one for "Wis filters" =
   everything on, one for "Compacte weergave"), note in step 50 that the compact switch is in
   scope, update STATE, and commit (`docs(step-50): design round result`).
2. Before writing code, list for me anything in the spec that conflicts with today's behaviour
   in `step-50-inventory.md` or with an earlier decision (for example "Niets" leaving a group
   empty, the chip rules, where "Compacte weergave" is saved, the Toetstype reset), and anything
   the spec leaves open. Stop and wait for my answers if there is something to decide.
3. Then do sub-task 50.0 (vak scoping, decisions 136-138) and stop to report.
4. Then continue with step 50.3 (the `filter-sidebar` component on the existing filter state,
   jsdom tests, one pilot tab: Toetsen) and stop to show me the pilot, as the plan says.

---
