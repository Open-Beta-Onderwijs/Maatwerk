# Review 1.0, chunk 11: UI styles (lighter pass)

Reviewer: fresh-context subagent, 2026-12-14, branch `step/55-release` at `d7a439a`.

Scope: all CSS of the UI: `ui/src/styles/*.css` (45 files), `ui/src/style.css`,
`ui/src/editor.css`, `ui/src/editor-cm.css`, `ui/src/pdf-viewer.css` (16 423 lines in total).

Read: `CLAUDE.md`; `docs/phase-2/design/README.md` section 2 (tokens, accents, contrast rule) and
the accessibility line of section 6; `ui/src/styles/tokens.css` whole; the `@import` lists of
`style.css` and `editor.css`; `ui/index.html`, `ui/editor.html`, `ui/pdf-viewer.html` (head and
class use); `ui/src/theme.ts`, `ui/src/components/avatar.ts`, `ui/src/editor-init.ts` (theme
handling) and the TS that builds dynamic class names where a trace led there. Everything else in
scope was read through targeted scripts and the regions they pointed at (below), not line by line.
No file was changed except this review; no checks were run.

How the mechanical checks were done (read-only node scripts in the session scratchpad):

- Dead classes: every `.class` in a selector of every CSS file, searched as a substring in all
  non-test `.ts`/`.html` under `ui/src` plus `ui/index.html`, `ui/editor.html`,
  `ui/pdf-viewer.html`. Misses were then checked by hand for template-built names (`foo-${x}`,
  `classList.add`), CodeMirror's own classes (`cm-*`) and the value sets that feed them.
- Dead ids: the same for `#id` selectors (one miss, which turned out live in `exam-fields.ts`).
- Custom properties: every `--name:` definition against every `var(--name)` in CSS and every
  `--name` in TS.
- Duplicate selectors: identical selector text (same `@media` context) defined twice or more.
- `!important`, `z-index`, `outline: none|0`, `prefers-reduced-motion`, `@keyframes`, raw hex and
  `rgba()` outside `tokens.css`: grep, then each hit read in context.
- Contrast: WCAG relative luminance on the token pairs that are cheap to compute (all 21 accents,
  RTTI, status, tooltip, trend, muted).

## Summary

The token system is in good shape: one `tokens.css`, both themes and 21 accents defined as the
spec says, every SPDX header present, only two unused tokens and one undefined one (with a
fallback). Light-only islands (`.score-grid`, `.po-sc-table`) are done on purpose and documented
in the token file. Component CSS in the main window mostly uses tokens; most raw colours left are
`#fff` on coloured fills or shadows.

Two majors. The RTTI colours are used as text colour (toets cards, exam overview) and fail the
spec's own 4.5:1 rule badly in the light theme (2.5:1 for T2). And the editor window has a
parallel palette of about 135 raw hex values in `editor.css` and never sets `data-theme` or
`data-accent`, so the full-screen editor is always light/blauw while the token-based AI and
Berichten panes in that same window would be ready for both. That gap is known ("the editor
stays in the light look", STATE), but for 1.0 it is the largest theme hole.

The minors are cleanup: about 30 dead selectors (mostly leftovers of the step 53b Instellingen
rebuild), rules for one selector split across two files, a handful of `!important` used to win
specificity fights, raw colours that duplicate a token and so miss the dark value, spinners and
a slide-in that ignore reduced motion, one keyboard focus ring removed with no visible
replacement, and an ad hoc z-index ladder from -1 to 10000.

## Findings

### Blockers

None.

### Majors

**M1. RTTI colours used as text fail the 4.5:1 contrast rule in the light theme.**
`ui/src/styles/tokens.css:59-62` defines `--rtti-r: #3a9a4a`, `--rtti-t1: #2a9fc4`,
`--rtti-t2: #e0922f`, `--rtti-i: #d24a45` for both themes ("UI only"). They are used as
`color` on text: `ui/src/styles/toetsen.css:225-234` (`.tcard-rtti .rtti-r` etc., the letters
R/T1/T2/I on every toets card, built in `screens/toetsen/cards.ts:119`) and
`ui/src/styles/overview-exam.css:74-85` (`.xo-rtti--*`, the column headers of the exam
overview). Measured on `--surface`: light R 3.56, T1 3.06, **T2 2.52**, I 4.37; dark I 3.70.
The design spec (`docs/phase-2/design/README.md` section 6) says "Text contrast >= 4.5:1 in
both themes". The fills (`overview-charts.css:201-211`, `score-grid.css:119-128`) are fine as
non-text marks. Why it matters: the category letters are small bold text that a teacher reads
to see which category a question is; T2 orange on white is hard to read. Fix: add
`--rtti-*-text` tokens per theme (darker shades in light, lighter in dark, same hue) and use
them for the two `color:` rule sets; keep the fills as they are. This is a visual design
change, so check the shades with the user.

**M2. The editor window bypasses the tokens and ignores the teacher's theme and accent.**
`ui/src/editor.css` holds about 135 raw hex values (the next highest component file has 15),
for example `ui/src/editor.css:30-31` (`background: #f5f6f8; color: #1b2230;` on `body`),
`:327-331` (`.tb-symbol-search` border `#d0d5de`, focus `#4a90d9`), `:927` (`#f6f8fa`),
`:939-941` (`#eef4ff`); the most frequent are `#fff`, `#e1e4ea`, `#e8edf4`, `#2c3e50`,
`#4a90d9`, `#2f6fd6`, `#2560bf`. Some are token values copied by hand (`#2f6fd6` is blauw's
`--accent`), some are off-palette (`#4a90d9`, `#2c3e50`, `#2560bf`). `ui/src/editor-cm.css`
adds 21 more (the Typst token colours, which is fine for a code theme) and
`ui/src/pdf-viewer.css` 19. The tokens _are_ loaded in the editor document (through
`styles/editor-ai.css:8` `@import './tokens.css'`), and the AI and Berichten panes there use
them, but nothing in `editor-init.ts` sets `data-theme`/`data-accent` (only `main.ts`,
`login.ts` and `user-badge.ts` call `theme.ts`). Result: a teacher on the dark theme or another
accent gets a bright blauw editor; the AI pane's `var(--accent)` and the toolbar's hard-coded
`#2f6fd6` only agree because both fall back to blauw. `docs/STATE.md:3215` records "the editor
stays in the light look (it has no theme yet, as before)", so this is a known gap, not a
regression. Why it matters: it is the biggest theme hole left for 1.0, and the hand-copied
values drift from the tokens (`#4a90d9` is no Maatwerk colour). Fix, in two steps: replace the
raw values in `editor.css` and `pdf-viewer.css` by the matching tokens (`--bg`, `--surface`,
`--surface-2`, `--border`, `--text`, `--muted`, `--accent`, `--accent-ring`); then apply the
user's look in the editor window (pass it from the main window or read it from the user file
like `applyUserLook`). The first step is safe on its own and makes the second one small.

### Minors

**m1. About 30 dead selectors, mostly from the Instellingen rebuild.** See the list in "Dead
rules" below. The `.school-*` block in `ui/src/style.css:488-630` and the `.voorzitter-*`,
`.inst-grid`, `.inst-field`, `.gegevens-intro`, `.inst-ai__tag` rules in
`ui/src/styles/beheer.css` lost their markup in `f0c0f1f` (step 53b, "rebuilt with a save bar,
pages as cards"); `git log -S` shows the TS that produced them is gone. `beheer.css:134-135`
still points readers to "style.css: .school-card and its fields". Why it matters: about 200
lines that look live, and a stale pointer. Fix: delete them (and the comment); a visual test run
should show no change.

**m2. One selector, two places: rules split across files and repeated in a file.** Found by the
duplicate-selector scan:

- `.inst-card__head`: `styles/beheer.css:211` (flex, `align-items: center`, `gap: 8px`) and
  `styles/instellingen.css:96` (`align-items: flex-start`, `gap: 16px`); the second silently
  overrides half of the first.
- `.settings-menu__item`: `styles/beheer.css:324` and `styles/instellingen.css:24`.
- `.rtti-pane__top`: `styles/beheer.css:381` and `styles/instellingen.css:247`.
- `.dlg.modal-scores`: `styles/scores.css:10` and `styles/berichten-placement.css:18`.
- `.ov-tip`: twice in `styles/overview-tables.css` (`:6` and `:30`).
- `.og-op-item input`: twice in a row in `styles/opdrachten-genereren.css:191` and `:194`.
- `#opdracht-list`: `styles/versies.css:7` and `:141`, plus `styles/item-cards.css:240` and
  `:283` (with `#rubric-list`).

Why it matters: the result depends on `@import` order in `style.css`, so moving an import
changes the layout, and a reader of one file does not see the override. Fix: merge each into
the file that owns the component (the `inst-`/`settings-menu` rules into `instellingen.css`).

**m3. `!important` used to win specificity fights in component rules.** The utility classes
(`style.css:1626-1694`) are documented and fine. Not so: `style.css:462-465` (`.jl-btn`,
`.per-btn`, `.sub-btn`: width, height, padding, font-size), `style.css:480-484` (seven toggle
classes: height, padding, display, align-items), `style.css:691-693` (`.sec-btn-inactive`),
`style.css:854` (`.gst-group-th`), `styles/overview.css:87-88` (`.xo-grade--override .ov-pill`
border and colour), `styles/toetsen.css:604` (`.exam-edit-body .sec-btn-inactive`, which
itself has to beat the earlier `!important`). Why it matters: each one forces the next override
to use `!important` too (toetsen.css:604 already does). Fix: give these buttons a size modifier
on `.tog-btn` in `controls.css` (for example `.tog-btn--square`) and drop the `!important`;
for `.ov-pill` raise specificity with the state class instead.

**m4. Raw colours that duplicate a token and so miss its dark value (main window).**
`styles/filter-sidebar.css:311` `.filter-scrim` uses `rgba(16, 24, 40, 0.42)`, which is the
light `--scrim`; in the dark theme `--scrim` is `rgba(0, 0, 0, 0.55)`, so this one scrim is
lighter than every dialog's. `styles/filter-sidebar.css:269` has its own shadow instead of
`--shadow-popover`/`--shadow-modal`, so it does not switch either. `styles/login.css:276`,
`:586`, `:589`, `:592` hard-code `#9aa1ad`, `#c9ced8`, `#6b7380`, `#272c35`, which are exactly
`--disabled` (light), `--border-strong` (light), `--disabled` (dark) and `--surface-2` (dark);
`styles/po-grade.css:339` uses `#1b2230` (= `--sc-ink`). In the editor:
`styles/editor-ai-review.css:19` copies `--shadow-modal`, `styles/editor-ai-composer.css:207`
nearly copies `--shadow-popover`. Why it matters: the token file's own rule ("Component CSS
only uses these semantic names, never raw colours", `tokens.css:5-7`) and dark-theme drift.
Fix: use the tokens; the login dark block then collapses to the token values.

**m5. Animations without a reduced-motion variant.** Most animated files have a
`prefers-reduced-motion` block (busy overlay, buttons, dialog, cards, login, filter sidebar).
Missing: `style.css:420` `.rapport-spinner` (0.7 s spin), `style.css:898` `.bg-notice`
slide-in (`bg-notice-in`), `styles/editor-ai-run.css:22` `.ai-spinner` (0.9 s spin).
`busy-overlay.css:36` and `buttons.css:148` set the precedent for spinners (slow to 2.4 s).
Why it matters: consistency with the rest of the app and with spec section 6. Fix: add the same
slow-down for the two spinners and drop the slide for `.bg-notice`.

**m6. A keyboard focus indicator removed without a replacement.** `ui/src/editor.css:937-942`:
`.vragen-row:hover, .vragen-row:focus { background: #eef4ff; outline: none; }`. The rows are
focusable (`editor-live.ts:318` `row.tabIndex = 0`, Enter picks the question). The only focus
cue is a background at about 1.1:1 against white, identical to hover. Every other
`outline: none` in scope was checked and has a replacement (`:focus-within` on the wrapper, an
inset box-shadow, or an `::after` ring). Fix: keep the hover background, and give
`.vragen-row:focus-visible` an inset `box-shadow: inset 0 0 0 2px var(--accent)` like
`.ber-menu__row:focus-visible` (`berichten-menu.css:143-146`).

**m7. No z-index scale.** 24 distinct values from -1 to 10000 in 17 files. The layering
mostly holds (screens < 900 menus < 1000 dialogs < 1001 tooltip < 5000 busy overlay < 9998
notices < 9999 toasts < 10000 splash/dev), but `.csel-dropdown` (`style.css:1239`) and
`.exam-menu` (`styles/menu.css:7`) share 9999 with the toasts and sit above the busy overlay
(5000), so an open custom select stays clickable over "busy". In the editor, `#diff-modal` and
`#error-popover` share 3000 (`editor.css:631`, `:1027`). Why it matters: the next overlay picks
a number by guess. Fix: a small set of tokens (`--z-sticky`, `--z-menu`, `--z-dialog`,
`--z-tooltip`, `--z-busy`, `--z-toast`) in `tokens.css`, and check whether dropdowns belong
under the busy overlay.

**m8. Several light accent text colours fall under 4.5:1 on the page background.** The spec
checks `--accent-text` against the surface (`README.md` section 2.2), and all 21 pass there
(mint is exactly 4.50). On `--bg` (`#f5f6f8`) eight drop under: oranje 4.25, geel 4.38, blauw
4.45, koraal 4.36, koper 4.29, oker 4.37, mint 4.16, turquoise 4.41. Why it matters only where
accent text sits directly on the page background (links or active labels outside cards, for
example a screen-header action); I did not trace every use. Fix: either check which rules put
`--accent-text` on `--bg`, or darken those eight light text shades slightly.

### Nits

**n1. Unused tokens.** `--tree-line` (`tokens.css:24`, `:126`) and `--fs-title` (`:70`) are
defined and never read by CSS or TS.

**n2. Undefined token.** `style.css:966` reads `var(--presence-ring, var(--surface))`;
`--presence-ring` is defined nowhere, so the fallback always applies. Use `var(--surface)`.

**n3. Unused avatar variants.** `.avatar--56`, `.avatar--64` (`styles/avatar.css:51`, `:69`)
and `.avatar--ring-none` (`:80`): no caller passes size 56 or 64 or `ring: 'none'` (callers:
`thread.ts`, `user-menu.ts`, `editor-init.ts`, `presence.ts`, `gebruikers.ts`, `login.ts`,
`notices.ts`, `user-badge.ts`). Trim `AvatarSize` and the CSS together, or keep them as API on
purpose.

**n4. Dark border equal to its fill.** `styles/berichten.css:24-25`: in the dark theme
`--ber-chip-l-bg` and `--ber-chip-l-border` are both `#43301e`, so the leerling chip has no
visible border there while the light one does. Intended or a copy slip; worth one look.

**n5. Fallbacks that hide missing tokens.** `styles/avatar.css:17-19`, `:75`, `:78`, `:108` and
`styles/photo-crop.css:86`, `:94` use fallbacks like `var(--accent, #2f6fd6)`,
`var(--surface, #fff)`. Both documents that load these files also load `tokens.css`, so the
fallbacks never apply and would only mask a broken import.

## Dead rules

Selectors whose class no TS/HTML in `ui/` produces (method in the header; template-built names
checked against their value sets). Line numbers are the first rule; "+" marks more rules for
the same class.

| Selector                                                    | Where                            |
| ----------------------------------------------------------- | -------------------------------- |
| `.rtti-summary`                                             | `ui/src/style.css:391`           |
| `.school-card`                                              | `ui/src/style.css:488`           |
| `.school-logo-wrap`                                         | `ui/src/style.css:499` (+511)    |
| `.school-logo-empty`                                        | `ui/src/style.css:536`           |
| `.school-fields`                                            | `ui/src/style.css:544`           |
| `.school-field-row`                                         | `ui/src/style.css:553`           |
| `.school-field-label`                                       | `ui/src/style.css:559` (+511)    |
| `.school-field-value-wrap`                                  | `ui/src/style.css:567`           |
| `.school-field-text`                                        | `ui/src/style.css:575`           |
| `.school-watermark-wrap`                                    | `ui/src/style.css:618`           |
| `.school-watermark-side`                                    | `ui/src/style.css:625`           |
| `.checkbox-item`                                            | `ui/src/style.css:749`           |
| `.rtti-uitleg-section-header`                               | `ui/src/style.css:1420`          |
| `.rtti-uitleg-section-title`                                | `ui/src/style.css:1426`          |
| `.rtti-uitleg-hint`                                         | `ui/src/style.css:1454`          |
| `.u-nowrap`                                                 | `ui/src/style.css:1665`          |
| `.voorzitter-row`                                           | `ui/src/styles/beheer.css:56`    |
| `.voorzitter-field`                                         | `ui/src/styles/beheer.css:73`    |
| `.voorzitter-gast`                                          | `ui/src/styles/beheer.css:80`    |
| `.voorzitter-field-label`                                   | `ui/src/styles/beheer.css:89`    |
| `.gegevens-intro`, `.gegevens-intro .hint`                  | `ui/src/styles/beheer.css:138`   |
| `.inst-grid`, `.inst-grid .inst-field:first-child`          | `ui/src/styles/beheer.css:217`   |
| `.rtti-pane__footer`                                        | `ui/src/styles/beheer.css:396`   |
| `.inst-ai__tag`, `.inst-ai__tag.is-on`                      | `ui/src/styles/beheer.css:535`   |
| `.filter-btn-label`                                         | `ui/src/styles/controls.css:297` |
| `.avatar--56`, `.avatar--64`, `.avatar--ring-none` (see n3) | `ui/src/styles/avatar.css:51`    |

Checked and live (flagged by the substring scan, produced dynamically): `.school-field-naam` /
`-motto` (`school.ts:76`), `.diff-same` (`editor-live.ts:351`, kind `same`), `.ov-kind--se-po`
(`overview/common.ts:39`, `TestKind`), `.test-badge--*`, `.trend-arrow--*`, `.vfit--*`,
`.xo-rtti--*`, `.ov-rtti--*`, `.sc-row--*`, `.sc-pct-key--*`, `.po-sc-cat--*`,
`.po-sc-status--*`, `.rubric-chip--*`, `.ber-chip--*`, `.ain-col--*`, `.ais-logo--*`,
`.dlg--*`, `.form-field--grow-*`, `.toast-*`, `.presence-*`, the `is-*` states of the AI cards
(`editor/ai/cards.ts`), all `cm-*` (CodeMirror), and the `tb-*` toolbar classes
(`ui/editor.html`). Not checked: attribute selectors and `:root[data-*]` states.

## Files over ~500 lines

| File                           | Lines | Split worth it?                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/src/style.css`             |  1824 | Yes. It is a grab bag of 29 sections: base and tab bar (45-297) could be `shell.css`; the modal (876-1090), toast (1091-1170) and CustomSelect (1171-1273) sections fit `dialog.css`/new `toast.css`/`controls.css`; RTTI uitleg (1419-1557) belongs with `instellingen.css`; the dead school block (m1) goes. |
| `ui/src/editor.css`            |  1044 | Yes, together with M2: header + toolbar + popups (35-500) as `editor-toolbar.css`, the panes, diff modal and Vragen panel as the rest.                                                                                                                                                                         |
| `ui/src/styles/toetsen.css`    |   768 | Maybe: "Toets bewerken" (496-682) and "Nieuwe poging" (683-768) are modals, not the screen, and could be `toets-edit.css`.                                                                                                                                                                                     |
| `ui/src/styles/login.css`      |   618 | No: one screen, clear sections.                                                                                                                                                                                                                                                                                |
| `ui/src/styles/item-cards.css` |   596 | Maybe: the preview panel (238 to the end) is its own component (`components/preview-panel`).                                                                                                                                                                                                                   |
| `ui/src/styles/beheer.css`     |   592 | After m1/m2 it shrinks; move the Instellingen parts (206-433, 549-592) into `instellingen.css` and it falls well under 500.                                                                                                                                                                                    |
| `ui/src/styles/editor-ai.css`  |   560 | No: already split in step 53.7; just over the line.                                                                                                                                                                                                                                                            |
| `ui/src/styles/controls.css`   |   558 | No: one family of controls; the dev look menu (around line 60) could leave, but it is small.                                                                                                                                                                                                                   |

## Seen outside scope

- The editor window never applies the user's theme or accent (`ui/src/editor-init.ts` has no
  `theme.ts` call); see M2. The fix is in TS, not CSS.
