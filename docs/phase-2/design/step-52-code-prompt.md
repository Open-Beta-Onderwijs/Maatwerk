# Claude Code prompt: step 52 after the design round

The prompt the user gives Claude Code to continue step 52 after the Claude Design round of
2026-12-08. The text between the lines is pasted as is.

---

Read CLAUDE.md, PLAN-2.md sections 1-3 and docs/STATE.md, then the step 52 section of PLAN-2.md.

The step 52 design round is done (sub-task 52.1). The result is in the repo, uncommitted, on
branch `step/52-opdracht-versions`:

- `docs/phase-2/design/step-52-versies.md`: the spec (source of truth; it wins over the mocks);
- `docs/phase-2/design/mocks/Versie*.dc.html` and `Voorbeeld*.dc.html`: boards 88-99;
  `VersieGekozen` (97) is the chosen design, `Voorbeeld98` (98) the shared preview panel;
  `VersieScherm`, `VersieDialoog` and `Voorbeeld` are the building blocks whose `renderVals()`
  hold the layout arithmetic (tray geometry, outline path);
- `docs/phase-2/design/README.md`: board row 88-99 and a pointer in 4.17.

My choices (2026-12-08): the group as the exam stack with a letter badge (B); with the preview
open groups do not open and the version switch A | B | C plus "+ Versie" sits in the preview's
top bar after a separator (only "+ Versie" when there is one version); ⋮ "Versie toevoegen"
after Kopiëren, a short Versie text field with the error "Versie B bestaat al in deze groep";
filters: the pill says "1 van 3 versies voldoet aan filters"; Kopieer naar… with a checkbox per
version. Two changes reach beyond versions: the **shared preview panel** (Opdrachten and Rubrics,
`components/preview-panel`) gets the new two-row header with the top bar, and a **loading state**
(a 3 px bar under the top bar plus the page shape with "Voorbeeld wordt gemaakt…", after 150 ms).

Do this:

1. Check the design files (prettier, links), record my choices as new decisions in PLAN-2.md
   section 2 (next free numbers; at least: the group and badge, the switch in the preview's top
   bar, the shared preview header for Rubrics too, the loading state), add the preview header
   and loading state to step 52's scope (or propose a separate sub-step if you think it is
   cleaner), update STATE, and commit (`docs(step-52): design round result`).
2. Before writing code, list for me anything in the spec that conflicts with the model answers
   in `step-52-prompt.md`, with an earlier decision or with today's code (for example the letter
   on a lone opdracht, deleting Versie A, where the version letter goes in the Typst page, how the
   cache keys versions), and anything the spec leaves open. Stop and wait for my answers if there
   is something to decide.
3. Then continue with step 52.2 (the model), as the plan says, and stop at its STOP gate.

---
