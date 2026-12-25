---
paths:
  - 'Cargo.toml'
  - '**/Cargo.toml'
  - 'Cargo.lock'
  - 'package.json'
  - 'ui/package.json'
  - 'package-lock.json'
  - 'deny.toml'
  - 'THIRD_PARTY_LICENSES.md'
  - 'crates/maatwerk-core/assets/eindtermen/**'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Dependencies and licences

- Only AGPL-compatible licences: MIT, Apache-2.0, BSD, ISC, Zlib, MPL, OFL, LGPL, GPL, AGPL.
  Never proprietary or "non-commercial" code, fonts or Typst packages. A new licence is a
  stop-and-ask item.
- One allowlist: `deny.toml` (cargo-deny reads it; `tools/check-npm-licenses.mjs` reads it for
  npm). The build refuses dev dependencies that end up bundled.
- A new shipped dependency: add it to `THIRD_PARTY_LICENSES.md` and run `npm run notices`
  (regenerates `THIRD_PARTY_NOTICES.txt`, needs cargo-about 0.9).
- One data file has its own licence: `crates/maatwerk-core/assets/eindtermen/programmas.json` is
  CC-BY-4.0 (SLO's dataset, M5 decisions 78 and 79), not AGPL. Its credit stands in
  `THIRD_PARTY_LICENSES.md`, `THIRD_PARTY_NOTICES.txt` and Over Maatwerk; keep it when the data
  changes. It is not a dependency, so `deny.toml` does not list it.
- Check: `cargo deny check licenses bans sources advisories` and `npm run licenses`.
- npm versions are exact in `package.json`; Rust versions are locked in `Cargo.lock`. Updates go in
  their own commit with the reason.
