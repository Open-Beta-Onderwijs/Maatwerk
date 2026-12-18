---
paths:
  - 'src-tauri/**'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Tauri shell (`src-tauri/`)

- Thin handlers: parse the arguments, call `maatwerk-core`, map the error. No business logic,
  no grade numbers, no file formats here.
- Rights are checked in Rust, default deny (`maatwerk-core::rights`, `docs/reference/rights.md`).
  A new command gets its row in that table (docent/bestuur, gast, beheer) before it is built.
- Paths from the UI go through `maatwerk-core::paths` (reject `..`, absolute paths, symlink
  escapes).
- Heavy work (Typst, PDF merge, directory walks, encryption of many files) runs in
  `spawn_blocking`, never on the async runtime.
- After adding or changing a command or a type it carries: `npm run bindings` (from PowerShell)
  regenerates `ui/src/bridge/bindings.ts`; commit it with the change, then update the mock bridge.
- Command tests: `src-tauri/src/command_tests.rs`. Cargo from PowerShell only.
