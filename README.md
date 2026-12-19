# Maatwerk

Desktop app for Dutch secondary-school teachers (the app is in Dutch): enter exam scores, analyse
them with the RTTI framework (Reproductie, Training, Transfer, Inzicht), and produce
per-student reports and remedial assignments (opdrachten) written in Typst. Several teachers of a
school share one data folder, for example through OneDrive. Built with Rust and Tauri 2; a port of
an earlier Electron app.

## Install

Installing on Windows, macOS and Linux, the data folder, backups and problems:
[`docs/install.md`](docs/install.md).

## Development

`docs/dev-setup.md` (prerequisites), `CLAUDE.md` (commands), `docs/architecture.md` (map),
`docs/release.md` (release process), `docs/process/README.md` (how a step runs), `ROADMAP.md`,
`PLAN.md` and `docs/STATE.md` (plan and status), `docs/archive/` (phases 1-2).

## Licence and source

Copyright © 2026 Open Beta Onderwijs - Matthias Kortleven.

Maatwerk is free software: you can redistribute it and/or modify it under the terms of the GNU
Affero General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version (`AGPL-3.0-or-later`, see `LICENSE`). It is
distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.

- **Source:** https://github.com/Open-Beta-Onderwijs/Maatwerk. Every exe states its version and
  build (`git describe`, e.g. `v0.2.0-parity-4-gef073ac`) under "Over Maatwerk", so the matching
  source can be found by tag or commit.
- **Third-party components:** an overview is in `THIRD_PARTY_LICENSES.md`; the full licence texts
  of everything inside the exe are in `THIRD_PARTY_NOTICES.txt`. Distributing the exe:
  [`docs/install.md`](docs/install.md#licence-and-distribution).
- **In the app:** "Over Maatwerk" (startup screen, or the title in the top bar) shows the licence
  notice, the source link, the licence text and the third-party notices to every user.
