<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Archive

Archived files keep their old internal links: they record history as it was. Links that point to
moved or archived files may not resolve. The tags are the fixed points: check out a tag to see a
document in its original place.

Moved here with `git mv` in step 56 (decision 244); `git log --follow <file>` shows the full
history.

| Folder     | What                                                                                                                                                                                                                                                                                                                                       | Tags                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `phase-1/` | The port of the Electron app to Rust + Tauri: `PLAN.md`, the reviews of steps 0-10, the step 1 analysis of the Electron app (`architecture-review.md`, `reference/`)                                                                                                                                                                       | `step-00` … `step-10`, `v0.2.0-parity` … `v0.3.x`                       |
| `phase-2/` | Redesign and features up to 1.0: `PLAN-2.md` (decisions 1-262), `ROADMAP.md`, the full `STATE.md`, `backlog.md`, `parity.md`, quirks and naming map, step notes and prompts, design rounds, reviews, the friction scan                                                                                                                     | `step-13` … `step-55`, `v0.4.0` … `v1.0.0`; step 56 ends with `phase-3` |
| `M1/`      | M1 (1.1, README and online demo): `PLAN.md` (decisions 1-53; 43-53 plan M2.1 and carry over to the M2 `PLAN.md`), the STATE of step M1.1 (`state/`), its review (`reviews/`)                                                                                                                                                               | `step-M1.1`, `v1.1.0`, `closeout-M1`                                    |
| `M2/`      | M2 (1.2, Second admin): `PLAN.md` (decisions 1-40; 28-40 plan and record step M2.1), the STATE of step M2.1 (`state/`), its review (`reviews/`)                                                                                                                                                                                            | `step-M2.1`, `v1.2.0`, `closeout-M2`                                    |
| `M3/`      | M3 (1.3, Vakken, with the layout of M4): `PLAN.md` (decisions 1-120; 31-120 plan and record steps M3.1-M3.7), the STATE of each step (`state/`), the reviews (`reviews/`), the numbers notes and design round 21 (`notes/`)                                                                                                                | `step-M3.1` … `step-M3.7`, `v1.3.0`, `closeout-M3`                      |
| `M5/`      | M5 (1.5, Eindtermen and Doorlopende leerlijn; 1.4 was skipped): `PLAN.md` (decisions 1-205; 35-205 plan and record steps M5.1-M5.12), the STATE of each step (`state/`), the reviews (`reviews/`), the planning input, design round 22, the catalogue and onderwerpen notes, the rules and numbers of the results per onderwerp (`notes/`) | `step-M5.1` … `step-M5.12`, `v1.5.0`, `closeout-M5`                     |
| `M<n>/`    | From phase 3 on: one folder per milestone, filled by the close-out (`docs/process/milestone-closeout.md`)                                                                                                                                                                                                                                  | `step-M<n>.<k>`, `v1.<n>.0`, `closeout-M<n>`                            |

Files that stayed live moved out of `docs/phase-2/`: the grade rules are
`docs/reference/grade-rules.md`, the encrypted layout `docs/reference/storage-layout.md`, the
design spec, mocks and assets `docs/design/`.
