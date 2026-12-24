<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-24 (M3.7: start, d and the checks that do not need the demo)
Branch: `step/M3.7-demo-ci-release`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`. M3.6 is merged (PR #30, tag `step-M3.6`) and approved (M3 decision 112).

## Step M3.7 (2026-12-24): Demo, README shots, CI and release 1.3.0

Plan: `PLAN.md` section 4, "M3.7" (size M). Started from `main` at `86705b01`.

Baseline: fmt, lint, typecheck, links, knip and SPDX run here. Clippy, the Rust tests, `npm test`, e2e and the
policy checks are taken over from the CI of PR #30, which passed on the same files.

- [ ] **Opening question** (below, 1). Nothing in the demo or its fixture is changed before the answer.
- [ ] a. Demo check (only looked at so far).
- [ ] b. Renders again.
- [ ] c. README shots again; Stop 1.
- [x] d. CI: a `v*` tag takes the packages of the green `main` run of its commit, else it builds
      (`tools/release-packages.mjs`, job `packages`); the build label is the version and the commit.
- [ ] Stop 2: the user's manual check; the short list is in `docs/manual-test.md`, "Migration to 1.3".
- [ ] e. Release: 1.3.0 is in every place since M3.2, and the notes and "Nieuw in deze versie" cover
      M3.1-M3.6. Left: the date in `ui/src/changelog/wat-is-nieuw.md` (now 22 december).
- [ ] f. `/step-finish`.

**Next action:** wait for the answer to question 1, then a, b and c.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS"). Three `main` runs of M3 ended red that way: before the
  tag `v1.3.0`, re-run the failed job, or the tag builds everything itself.
- The first real test of the tag run is the tag `v1.3.0` itself.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. What looked wrong in the groups of `demo` (user, 2026-12-21)? Pictures: `target/screens-M3.7/` (not in git).
   All 756 toetsen have exactly the groups they were made for. Most likely:
   - **(a, recommended: change nothing)** It was 1.2. There Scores invoeren showed every group sharing one
     schoolsoort: HV1C also in the toetsen of havo 1 and of vwo/gymnasium 1, and all havo and vwo classes in
     the toets of HV1C. Since M3.2/M3.4 a toets shows only its own groups.
   - (b) HV1C and HV2C should make the havo or the vwo toetsen instead of their own (M1 decision 38). Then
     the 12 `HV` toetsen a year go, or the schoolsoorten are combined.
   - (c) Vwo and gymnasium should be apart in klas 4-6 (groups `V4…` and `G4…`, or their own toetsen).
     Changes M1 decisions 31 and 36, the combination and all `VG` toetsen.
2. Two more proposals for `demo`, with question 1: one student who goes from wiskunde B to A during the year,
   and no resits without students (21 of 78). Neither is built.
