<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.8 started)
Branch: `step/M5.8-onderwerpen-links`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

None that wait. The smaller choices of M5.7 that the user has not seen yet are the ones without "approved" in
`docs/archive/M5/state/M5.7.md`.

## M5.8 Onderwerpen on exam questions and opdrachten

Plan: `PLAN.md` section 4, M5.8; decisions 38, 45, 46, 51-53, 63, 70-72, 75, 139.

**The branch starts from the open PR #39** (M5.7), at `4e4099fd`, not from `main` (user, 2026-12-26). After the merge of that PR: tag
the merge commit `step-M5.7`, push the tag, merge `origin/main` into this branch, no rebase. Before that merge the user still tests
M5.7 on a copy of real data (`docs/manual-test.md`, M-TOE-12 to 16).

**Baseline:** the gate ran on the same tree today, for PR #39: green, except WebKit on this PC (the three known drag tests, and four that
failed under load and pass alone).

**Stop 1 is answered** (user, 2026-12-25): M5 decision 117 is the OK for `questions[].onderwerpen` and `opdracht.json` `onderwerpen`
as in `docs/reference/data-files-v3.md`, "Links and settings". Anything beyond that text is a new question.

**Not approved:** nothing of the screens, wording, ARIA snapshots or choices of M5.8 has been shown to the user.

### Done

- **a. Core** (2026-12-26). Reading, the raise to 1.5.0, the warnings in Gegevenscontrole and the use per onderwerp were there since
  M5.4; now pinned by a test: an unknown id, or one of another vak, never refuses a save, also after scores and for a family. New:
  "Kopieer naar…" and "Kopiëren naar mijn vak" leave the onderwerpen of the source's lists behind and name them.

**Next action:** sub-task b, the column Onderwerpen with the picker.
