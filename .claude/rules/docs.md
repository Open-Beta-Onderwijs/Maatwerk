---
paths:
  - 'docs/**'
  - '*.md'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Documentation

- English, plain and short. Domain words stay Dutch (glossary in `CLAUDE.md`).
- Prettier formats Markdown (`npm run lint` checks it); a line starting with `45.` becomes a
  list item, so reword it. New files start with `<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->`.
- `npm run links` must pass: relative links and anchors in live files resolve.
- Where things go:
  - `ROADMAP.md`: milestones and the intake list (ideas, backlog items with their ids).
  - `PLAN.md`: decisions, working rules, status table and step sections of the current
    milestone. Decisions are added there with the date and "user".
  - `docs/STATE.md`: only the current step (done, in progress, next action, open questions,
    gotchas). When the step merges its section moves to `docs/archive/M<n>/state/`.
  - Reviews: `docs/reviews/<step>.md`. Step notes (numbers tables, checklists):
    `docs/notes/<step>-<topic>.md`. Both are archived at the milestone close-out.
    Code, tests and goldens name a note by its file name only (`M5.9-numbers.md`), because it moves
    at the close-out. A test never reads a note: its expected values stand in the test or a golden.
  - `docs/archive/` is history: do not edit it except to add to it.
- Cite a phase 3 decision with its milestone, in code and docs: `M2 decision 33`, not
  `decision 33` or `PLAN.md decision 33` (numbers restart in every `PLAN.md`, which is archived
  at the close-out). Phase 1-2 numbers (1-262) stand alone.
- An ADR for a decision that changes the architecture (`docs/adr/`, next free number).
