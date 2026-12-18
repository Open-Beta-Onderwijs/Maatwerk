---
paths:
  - 'crates/maatwerk-grades/**'
  - 'crates/maatwerk-grades-wasm/**'
  - 'crates/maatwerk-core/**'
  - 'ui/src/**'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Grade numbers: one source of truth

User rule of 2026-11-23, still in force. The rules themselves: `docs/reference/grade-rules.md`.

- Every grade, average, weighting, best attempt, SD, percentage, rounding or truncation is
  computed by `maatwerk-grades` (through `maatwerk-core` or the WASM build, ADR-0011). The UI
  and core never compute grade numbers with their own formulas; they only format the crate's
  result (decimal comma, fixed decimals).
- A derived number (another average, a new statistic) is built from crate functions.
- If no crate function fits: **stop and ask the user**. Propose what to add to the crate, give
  the alternatives with concrete worked examples (input grades and weights -> output under each
  option, edge cases included), and wait for the OK.
- `crates/maatwerk-grades` is never changed without the user's OK.
- Punten (thresholds, sums) are not grades: they may be rounded and formatted in the UI, with a
  comment at the site (decision 224 of phase 2).
- Any change to a grade, average, SD, percentage or rapport number: a before/after table on the
  fixtures (`/numbers-diff`) and the user's OK before the merge.
