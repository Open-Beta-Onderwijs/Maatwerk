<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-24 (M3.7: Stop 1 approved; step-finish)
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
- [x] Stop 1: approved in full by the user on 2026-12-24 (M3 decision 119).
- [x] The text of the logo and the watermark in Instellingen › School (user, 2026-12-24; M3 decision 120).
- [x] d. CI: a `v*` tag takes the packages of the green `main` run of its commit, else it builds
      (`tools/release-packages.mjs`, job `packages`); the build label is the version and the commit.
- [ ] Stop 2, **not done**: the user's manual check on a copy of real data, before the merge; the short
      list is in `docs/manual-test.md`, "Migration to 1.3".
- [x] e. Release: 1.3.0 in every place, the notes and "Nieuw in deze versie" cover M3. The release date is
      24 december 2026, in `ui/src/changelog/wat-is-nieuw.md` only: change it there if the release is later.
- [ ] f. `/step-finish`.

**Next action:** f, `/step-finish`. Then Stop 2, the merge, the tag `v1.3.0` and `/milestone-closeout`.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS"). Three `main` runs of M3 ended red that way: before the
  tag `v1.3.0`, re-run the failed job, or the tag builds everything itself.
- The first real test of the tag run is the tag `v1.3.0` itself.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

None.
