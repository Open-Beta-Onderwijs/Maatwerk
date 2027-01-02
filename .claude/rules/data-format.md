---
paths:
  - 'crates/maatwerk-core/src/storage/**'
  - 'crates/maatwerk-core/src/vault/**'
  - 'crates/maatwerk-core/src/{integrity,jsonfmt,app_version,ids,validate}.rs'
  - 'crates/maatwerk-core/src/validate/**'
  - 'crates/maatwerk-core/tests/fixtures/**'
  - 'docs/schemas/**'
  - 'docs/reference/data-files-v3.md'
  - 'docs/reference/storage-layout.md'
  - 'tools/fixtures/**'
  - 'ui/src/domain/types.ts'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Saved data: format changes

The format: `docs/reference/data-files-v3.md` (encrypted, normalised), schemas in
`docs/schemas/`. Teachers share one data folder between app versions, so an older app must not
damage what a newer one wrote.

A change to saved data is a **stop-and-ask** item. Once the user agrees, it needs all of:

1. An additive field (older versions keep it untouched) or a migration with a test.
2. A fixture test on the synthetic fixtures (`tools/fixtures`, fixed seed); regenerate the
   fixtures and say why in the commit message.
3. The minimum-version guard: raise `minAppVersion` (`app_version.rs`) when an older app would
   misread or drop the new data; say in the release notes what happens to older apps.
4. Update `data-files-v3.md` and the JSON schema.
5. A field with parts (a norm per level) can be damaged in one part; the good part keeps working.
   Test every reader (overviews, leerlingprofiel, rapport) with one good and one damaged part (M6.3
   m2, M6.4 M1, M6.5 M1).
6. A manual check by the user on a copy of real data before the release.
