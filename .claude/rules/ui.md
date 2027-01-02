---
paths:
  - 'ui/**'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# UI (`ui/`)

- Layering: screens and modals call the bridge (`ui/src/bridge`, `window.maatwerk`), the bridge
  calls Tauri commands. No business logic in the UI beyond presentation; grade numbers come from
  the grades crate (`.claude/rules/grades.md`). The mock bridge (`ui/src/bridge/mock`) backs the
  e2e tests and the catalogue: keep it in step with a command change.
- A window that edits writes only what the user changed, on the newest version of the file. What the
  user and a colleague both changed is refused with a message. Test it with a colleague's save while
  the window is open (majors in M5.6, M5.7 and M5.8).
- Drawing again after a save, a sync or a slow answer keeps the focus, the cursor, typed text and the
  scroll position. An answer for a page that was left, or for an older choice, draws nothing.
- While a save runs, or after it was refused, what is on the screen is not saved yet: an edit made
  meanwhile is neither lost nor taken as saved. Test with a save that is held back and with one that
  is refused (M6.1 M1, M6.3 M1, M6.5 m1).
- Look: the design spec is `docs/design/README.md` (the spec wins over the mocks in
  `docs/design/mocks`; read only the board you need, the mocks are large). Colours, sizes and
  radii come from `ui/src/styles/tokens.css`; check both light and dark, and the accents.
- CSP `style-src 'self'`: no `style=` attributes in markup and no inline `<style>`. Classes in
  `ui/src/styles/*.css`; setting a value through the CSSOM (`el.style.x = …`) is allowed for
  computed sizes and positions.
- UI text is Dutch, numbers with a decimal comma (`1,5`); format with the helpers in
  `ui/src/domain/format.ts`, never `toFixed` straight into the page.
- Accessibility: real buttons and labels, focus visible, roles and names that the ARIA
  snapshots can read. A view's ARIA snapshot (`ui/e2e`, `.aria.yml` next to the spec) changes
  only when the step changes that view; a diff in another view is a regression.
- `ui/src/bridge/bindings.ts` is generated (`npm run bindings`); never edit or Prettier it.
- Tests: Vitest next to the module (`*.test.ts`) or in `ui/tests`; Playwright in `ui/e2e`
  (mock build, Chromium and WebKit).
