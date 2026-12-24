<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-24 (M3.7: at Stop 1)
Branch: `step/M3.7-demo-ci-release`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`. M3.6 is merged (PR #30, tag `step-M3.6`) and approved (M3 decision 112).

## Step M3.7 (2026-12-24): Demo, README shots, CI and release 1.3.0

Plan: `PLAN.md` section 4, "M3.7" (size M). Started from `main` at `86705b01`.

Baseline: fmt, lint, typecheck, links, knip and SPDX run here. Clippy, the Rust tests, `npm test`, e2e and the
policy checks are taken over from the CI of PR #30, which passed on the same files.

- [x] Opening question: answered on 2026-12-24 (M3 decision 118).
- [x] g. The changes from the answer: shared filters (113), lower results (114), observaties (115), Havo
      filter (116), logo and watermark (117), groups test, B to A, resits (118).
- [x] a. Demo check, on the final demo data.
- [x] b. Renders again.
- [x] c. README shots again.
- [ ] Stop 1: the user looks at the demo and the README shots.
- [x] d. CI: a `v*` tag takes the packages of the green `main` run of its commit, else it builds
      (`tools/release-packages.mjs`, job `packages`); the build label is the version and the commit.
- [ ] Stop 2: the user's manual check; the short list is in `docs/manual-test.md`, "Migration to 1.3".
- [ ] e. Release: 1.3.0 is in every place since M3.2, and the notes and "Nieuw in deze versie" cover
      M3.1-M3.6. Left: the date in `ui/src/changelog/wat-is-nieuw.md` (now 22 december).
- [ ] f. `/step-finish`.

**Next action:** Stop 1. After it: Stop 2 (the user's check on a copy of real data), then e and f.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS"). Three `main` runs of M3 ended red that way: before the
  tag `v1.3.0`, re-run the failed job, or the tag builds everything itself.
- The first real test of the tag run is the tag `v1.3.0` itself.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

- The school's logo is shown only in Instellingen › School, although the text there says "Op de rapporten", and
  opdrachten have no watermark. Leave it, correct the text, or put them there (a template change, with new
  goldens)? `ROADMAP.md` intake "Logo and watermark".
