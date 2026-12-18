<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Claude Code prompt: step 53b, visual and workflow optimizations

The prompt the user gives Claude Code after the design round of 2026-12-09 (screenshots in
`docs/phase-2/design/step-53b/`, boards 100-109 on the live canvas, page "release-klaar (53b)").
PLAN-2.md has the step (section 4) and decisions 158-172 (section 1). The text between the lines
is pasted as is.

---

Read CLAUDE.md, PLAN-2.md sections 1-3 and docs/STATE.md, then the step 53b section of PLAN-2.md.
Step 53b: **visual and workflow optimizations**. Decisions 158-172 are the source of truth; this
file has the detail.

Ask me first whether step 53 has been merged. If yes, branch `step/53b-visual-workflow` from
`main`; if not, from the head of `step/53-backlog`. The working tree holds the uncommitted design
files of this round (see STATE).

## Sources

- Screenshots: `docs/phase-2/design/step-53b/NNN.png`. The number is the item number below.
- Mocks (Design Component files, same conventions as the other mocks; they do not run on their
  own and are not app code): `docs/phase-2/design/mocks/R100Login.dc.html` … `R109Instellingen.dc.html`.
  Read them for sizes, colours, states and texts; rebuild with the app's own components and CSS
  tokens (`styles/tokens.css`), light and dark.
- Live canvas (private to me; ask for a screenshot if you need one):
  <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>, page "release-klaar (53b)".

| Board | Mock file                                                                    | Item         |
| ----- | ---------------------------------------------------------------------------- | ------------ |
| 100   | `R100Login.dc.html`                                                          | 003          |
| 101   | `R101Scheiding.dc.html`                                                      | 010          |
| 102   | `R102Jaarlaagkaart.dc.html`                                                  | 015          |
| 103   | `R103Jaarlaagoverzicht.dc.html`                                              | 016-020      |
| 104   | `R104Aanwezigheid.dc.html`                                                   | 021          |
| 105   | `R105Rapportvinkje.dc.html`                                                  | 035          |
| 106   | `R106Varianten.dc.html` (building block `R106Genereren.dc.html`, board 106b) | 036          |
| 107   | `R107Footer.dc.html`                                                         | 037-038      |
| 108   | `R108FilterAnimatie.dc.html`                                                 | 062, 068     |
| 109   | `R109Instellingen.dc.html`                                                   | 119, 123-131 |

## My choices (2026-12-09)

- 010, separator: keep it, "vanaf de filters", in every tab with filters and in Instellingen.
- 036, Opdrachten genereren: **variant B** (two columns).
- 062/068, filter animation: **variant A** (together).
- Scrollbar jump: **option 1** (`scrollbar-gutter: stable`, fallback 3 where unsupported).

## Task 0: design files and conflicts

Commit the design files that are in the working tree (`docs/phase-2/design/mocks/R1*.dc.html`,
the screenshots in `docs/phase-2/design/step-53b/`, this file, the PLAN-2.md and STATE.md edits) after prettier: add a row "100-109 R1*" to the board
table in `docs/phase-2/design/README.md` and a short section 4.19 that points to this file
(`docs(step-53b): design round result`).

Then, **before writing code**, list for me anything below that conflicts with an earlier
decision, the spec (`docs/phase-2/design/*.md`), the grade rules or today's code, and anything
left open (including the "choices made without the user" of 2026-12-09 in PLAN-2.md section 1).
Stop and wait if there is something to decide.

## Items

Order is up to you (smallest risk first is fine). One sub-task per item or per group of related
items, each ending in a green commit, as PLAN.md section 2 says.

### 003 · Login: spacing and the line between Gast and Beheer (board 100)

With the gastaccount on, a vertical line appears between Gast and Beheer only. Remove that line.
Row gap between the two category rows 24 → 56 px; gap between the categories on the second row
96 px (and 48 + line + 48 before Beheer) → 112 px everywhere. In the narrow window scale the same
way (was 64 and 32: make it 80, no line). Update `step-49-login.md` and board 80's rules text in
the README so the spec matches.

### 010 · Separator between filter column and content (board 101, decision 159)

A 1 px `--border` line between the filter column and the content, starting at the top of the
filters (not under the tab bar), running to the bottom of the window. Put it in the shared filter
sidebar so every tab with filters gets it, and in Instellingen (item 119).

### Scrollbar jump on the tabs (no board)

The content shifts sideways as soon as a scrollbar appears. I chose option 1, with option 3 as
the fallback where the WebView does not support it (decision 160). For the record, the options were:

1. `scrollbar-gutter: stable` on the tab's scroll container. Reserves the gutter always; no JS.
   Supported by WebView2/Chromium. On macOS the default overlay scrollbars take no space, so
   nothing changes there. Check WebKitGTK on Linux; where unsupported, fall back to option 3.
2. `overflow-y: scroll` on the container: the track is always visible. Simple, works everywhere,
   but shows an empty track on short pages.
3. Measure the scrollbar width once (`offsetWidth - clientWidth`) into a CSS variable and pad the
   container when it does not scroll. Works everywhere, a little JS, also handy for modals that
   lock the page.
4. Thin custom overlay scrollbars (`::-webkit-scrollbar` styling plus an absolutely positioned
   track). Most work, most "app-like"; easy to get accessibility wrong.

Apply it to every tab's main scroll area and the modal bodies that can grow (overviews, Scores).

### 015-020 · Jaarlaag overview (boards 102, 103)

**Card (board 102, decision 161).** In Groepen, the first card of each jaarlaag section is a
verzamelkaart: a stack icon, "Jaarlaag N", chip "alle klassen", the class names instead of student
names, the histogram, mean ± SD and % onvoldoende of all students of the jaarlaag, footer
"100 leerlingen · 4 klassen". Style: same size as a group card, 1.5 px accent border at 40 %, no
stack shadow (the icon and the border are enough). Wiskunde, for example jaarlaag 4: verzamelkaart
"4 wiskunde A", then 4wisa1, 4wisa2; verzamelkaart "4 wiskunde B", then 4wisb3, 4wisb7; then C and
D the same way. A variant (or a jaarlaag) with only one class gets no verzamelkaart. Find out how a
group maps to its variant today, and **stop and ask** if it does not. The card is shown with
"Eigen groepen" too and always counts all classes of the jaarlaag (not only the filtered ones).

**Modal (board 103, Play).** The group overview modal, for the whole jaarlaag (reuse its code):

- Resultaten: all students, grouped per class as in the toetsoverzicht: a class header row with
  the class name, docent and count and the class mean per exam; footer mean and SD of the
  whole jaarlaag.
- Cijferverdeling: one histogram per exam over all students (not split per class), same bins
  as the group overview.
- Boxplot: per exam one bordered block: a header row with a chevron, the exam badge and name,
  and the box plot of all students ("alle klassen"); expanded, one indented row per class below
  it (lighter box, thin guide line on the left). **All blocks start collapsed**; "Alles
  uitklappen / inklappen" at the top right.
- RTTI-analyse: the RTTI trend over the year for all students together, and per exam one bar
  chart for all students (not per class).
- Observaties: the table of all students (observation × exam, "n (p%)", total), plus
  "Observaties per groep" as in the toetsoverzicht's Observaties tab (bars per class, a segmented
  control "Alle toetsen / per exam"). Class colours as in the toetsoverzicht: `groupColor(i, n)`
  in `modals/exam-overview/charts.ts` (the accent, lighter for each next class); use the same
  colours wherever the jaarlaag overview tells classes apart.

**Grade numbers:** every mean, SD, histogram count, quartile and percentage here comes from
`maatwerk-grades` (CLAUDE.md). If a jaarlaag-level number has no crate function (for example a
pooled SD or quartiles over several classes), stop and ask with worked examples, as CLAUDE.md
says.

### 021 · Presence (board 104)

Rules (me, 2026-12-09):

- **Aanwezig** = this colleague entered a score in the last 2,5 minutes.
- **Inactief (idle)** = Maatwerk is open but nothing was entered for 2,5 minutes.
- Presence is written and evaluated **once per minute** (today: heartbeat 15 s, writes every
  5 s, tick 5 s). Offline when no heartbeat arrived for 2,5 minutes. Constants: heartbeat
  60 s, offline after 150 s. List every current write trigger (modal open/close, cursor moves,
  app quit) in the conflict list with what you would keep; a single "offline" write on quit is
  fine.
- The cursor position in Scores invoeren also goes to once per minute. **Cheat between syncs:**
  score changes still arrive fast through sync. When a score of colleague X arrives, move X's
  cursor marker to that cell (and treat X as aanwezig) without waiting for X's presence file.
  Find out whether a score change tells you who made it; if that needs a data-format change,
  stop and ask.
- Look: no ring around the badge any more. Teams style: a status dot bottom right (about 40 % of
  the badge, min 11 px) with a 2 px ring in the surface colour; green `#1F8A3B` with a white tick
  = aanwezig, orange `#D9720B` with a white clock = inactief; `role="img"` with an aria-label.
  Sizes in board 104 (26 px on exam cards, 32 px in Scores invoeren). Tooltip: name, status,
  where (as now).

### 034 · Berichten panel animation and tag names

- Opening and closing the Berichten panel next to a large table (Scores invoeren) stutters,
  probably because the table relayouts on every frame. Cheating is fine. Suggested approach:
  measure first (performance profile, before/after numbers in the commit). Then do not animate
  the table's width: at the start set the table area to its final width at once (one reflow),
  and slide the panel in with `transform` only (compositor), or for closing keep the table
  narrow until `transitionend` and reflow once; add `contain: layout paint` on the table
  wrapper and `will-change: transform` on the panel during the animation; make sure no
  ResizeObserver or scroll handler re-renders the table during the animation (debounce to
  `transitionend`). Reduced motion: no slide.
- A tagged colleague shows as "J. de Vries" in a message. Show the full name "Jan de Vries"
  everywhere a tag is rendered in a message and in the composer. Check
  whether tags are stored as an id (then it is only rendering) or as text (then migrate existing
  messages; that is allowed, record it in `data-files-v3.md` and the commit message).

### 035 · Rapport without the histogram (board 105)

In the Rapport modal header, left of the close button: a checkbox "Cijferhistogram weergeven",
checked by default for every new rapport (not remembered). Unchecking or checking regenerates the
rapport without or with the jaarlaag grade histogram at the end of each student's report (loading
bar under the header as in board 98, after 150 ms). Pass it to the Typst template as a parameter;
make sure the flag is part of whatever caches or names the generated PDF. If the PO rapport has
the same histogram, give it the same checkbox.

### 036 · Opdrachten genereren, tighter (board 106, variant B, decision 167)

Two columns. Left (440 px, a light grey tint, its own scroll): the "Negeer …" options on one line,
the koppelingen as one table (a row per observation or rule: icon and name with the number of
students right, the opdracht with its checkbox on the line below; "Geen passende opdracht" in
`--danger` with a link to make one or to ignore the filter), the two add buttons as light buttons
under the table, and a short hint. Right: "Leerlingen 161 van 161 aan", a search field, Alles aan
/ Alles uit, students per class collapsible with a class checkbox and "9 van 9", the observation
icons before the opdracht name instead of inside a chip. The list recounts as soon as something
changes on the left. Fixed footer (item 037-038). Variants A and C on the board are for comparison
only; the building block is board 106b (`R106Genereren.dc.html`, Tweak variant B).

### 037-038 · "Terug naar koppelingen" in the footer (board 107)

Remove the button from the content. One shared modal footer (as the profile's "← Vorige"):
left a secondary "← Terug naar koppelingen", disabled while generating;
right the status in `--muted` and the primary button. Generating: a real progress bar
(360 × 6 px, "Opdrachten worden gemaakt… 48 / 161") instead of the spinner, plus the 3 px bar
under the header, footer status "48 van 161 opdrachten". Done: "161 opdrachten · 322 pagina's"
and "Sluiten". The PDF viewer starts right under the header. Use the same progress bar and
3 px header bar wherever Maatwerk generates PDFs in a modal (Rapport, PO rapport, Afdrukken) and
still shows a spinner.

### 062, 068 · Animate the filters with the preview (board 108, variant A, decision 169)

Today the filter column disappears at once when the preview opens. New: the column slides and
fades to the left while the preview slides in from the right, together, 240 ms ease-out; the
Filters button next to the title fades in after 120 ms. Closing plays it backwards. The card grid
changes column count: avoid a visible jump (FLIP the cards, or crossfade the grid at the end).
`prefers-reduced-motion`: a 150 ms crossfade only. Same on Rubrics, Observaties and Opdrachten
(shared preview panel).

### 070 · Observatie modal opens slowly

"Observatie bewerken" and "Nieuwe observatie" take long to open; probably the icon picker (224
emoji). Measure first. Then: open the modal at once with the form, fill the picker in the next
frame or idle time; build the picker DOM once per session and reuse it (clone); consider
`content-visibility: auto` per category and warming the emoji font at startup. Target: modal
visible within 100 ms. Before/after numbers in the commit.

### 086 · User badge in the editor

Clicking the user badge (top right) in the Opdrachten-editor goes back to the Opdrachtenoverzicht
and opens the user menu there. It should open the user menu in the editor. Failing test first.

### 119, 123-131 · Instellingen (board 109, Play)

Rebuild the Instellingen tab so it matches the rest of the app:

- **Layout:** title "Instellingen" where other tabs have theirs; the menu in the filter column
  (same left edge, width and separator as the filters, item 010); content from the same left
  edge as the cards on other tabs, max 900 px wide.
- **Pages** (merged by me): SCHOOL: School, Secties, Cijfergemiddelden, RTTI-uitleg; GEGEVENS:
  Snapshots (settings + the list of existing snapshots), Onderhoud (Gegevenscontrole +
  Afgedrukte rapporten); PROGRAMMA: Editor en AI (compile time limit + AI switch). Keep old deep
  links working if anything links to the old pages.
- **Every page:** title 20/650, then the explanation as a grey line under the title (13 px,
  `--muted`, not italic, max ~680 px), then cards: heading 15/600 with an optional grey line and
  an optional action button right (Kopiëren naar…, Map openen, Opnieuw controleren); form rows
  as a 200 px label column and the control. Texts in board 109.
- **Saving:** no more pencils (School becomes plain inputs), no Opslaan button at the top or the
  bottom. On the first change a save bar appears at the bottom of the content: "Je hebt
  niet-opgeslagen wijzigingen op <pagina>", Annuleren, Opslaan (primary). An orange dot marks the
  page in the menu. Leaving the page or the tab with unsaved changes asks "Wijzigingen opslaan?"
  (Opslaan / Niet opslaan / Annuleren). Uploads (logo, watermerk) are staged and saved with
  Opslaan. Actions that are not settings (Herstellen…, Opruimen…, Opnieuw controleren, Map
  openen) act at once, as now, with their own confirmation.
- RTTI-uitleg (decision 172): on the Uitleg and Leeradvies cards a button "Standaardtekst
  invullen" left of "Kopiëren naar…" puts the example texts (today's placeholders, which vanish
  when the teacher types) into the fields, only into empty fields; on Grenswaarden the button is
  "Standaardwaarden herstellen" and sets every slider to 40 % and 70 %. Both mark the page dirty
  (save bar); nothing is saved until Opslaan. If Leeradvies has no example texts today, use those
  of board 109.
- Secties becomes one table (Vak, Sectievoorzitter, Sectiesecretaris, Gastaccount as a switch).
  Snapshots: the retention fields on one row. Onderhoud: status banner inside the card.

## End of the step

Gate, fresh-context reviewer (`docs/reviews/step-53b.md`), fix blockers and majors, then stop and
report, as PLAN.md section 2 says. Ask me for the release number (0.46.1 proposed). Include screenshots of every changed screen in light and dark
in the report.

---
