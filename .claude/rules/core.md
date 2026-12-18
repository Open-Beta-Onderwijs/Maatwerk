---
paths:
  - 'crates/maatwerk-core/**'
  - 'crates/maatwerk-cli/**'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Core and CLI

- `maatwerk-core` never depends on `tauri` (CI checks this). The CLI is a thin layer on core.
- Paths that come from outside go through `maatwerk-core::paths`.
- Data safety: every write goes through `storage` (`commit.rs`, `atomic.rs`): compare-and-swap on
  the expected content, atomic rename, no partial files, encrypted by `vault` (ADR-0012,
  `docs/reference/storage-layout.md`). Never write a data file with `std::fs` directly.
- Rights: `maatwerk-core::rights`, default deny; the session carries the role.
- Errors: typed errors in `error.rs`; the Dutch text for the user is made where the UI shows it.
- A data-format change follows `.claude/rules/data-format.md`.
- Specs cited by tests: storage rows S01-S40 (`docs/specs/storage-spec.md`), Typst paths A-D
  (`docs/reference/typst-contract.md`), domain sections (`docs/reference/business-rules.md`).
  Keep the ids when changing behaviour, and update the spec.
