# Berichten: design (step 48)

Result of the step 48 Claude Design round (PLAN-2 step 48.1; decisions 100-102, 118-123). This
file is the source of truth for the look and behaviour of Berichten; the boards illustrate it.
Where a board and this file disagree, this file wins.

- **Canvas:** page "Berichten" of <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>. The chosen
  combination is board 73 (`mocks/BerGekozen.dc.html`). The variant boards 64-68 stay as history.
- **Mock sources:** `mocks/Ber*.dc.html`. The building blocks are `BerThread` (thread and
  composer), `BerScores` (score modal), `BerOpdracht` (preview panel and editor) and `BerMenu`
  (message button and menu); the item boards import them.
- **Board numbers:** canvas boards 64-73 are the Berichten boards below. The repo's older
  `mocks/Cijfergemiddelden.dc.html` is also titled "64"; it is not on the live canvas.

| Board (mock file)                                | Covers                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| 64 BerItem1                                      | score modal, four placements (chosen: A, side panel)                      |
| 65 BerItem2                                      | opdracht preview panel and editor, four placements (chosen: B1 and A2-A5) |
| 66 BerItem3                                      | message button and menu, four variants (chosen: A with the filters of D)  |
| 67 BerItem4                                      | composer, tag chips, suggestion lists, reply, edit, delete, message menus |
| 68 BerKaarten                                    | thread marker on exam/PO and opdracht cards (chosen: B)                   |
| 69-72 BerScores, BerThread, BerOpdracht, BerMenu | building blocks (Tweaks: variant, theme, PO, screen size)                 |
| 73 BerGekozen                                    | the chosen combination, including the growing modal (decision 122)        |

## 1. Choices

| Part                     | Choice                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------- |
| Score modal, PO scores   | A: side panel inside the modal (section 3.1)                                          |
| Opdracht preview panel   | B: drawer over the rendered pages (section 3.2)                                       |
| Opdrachten-editor        | A: the right column shared with the AI assistant, rail button "Bericht" (section 3.3) |
| Message button and menu  | A: icon next to the avatar; menu with the filters of D (section 4)                    |
| Cards                    | B: red count next to ⋮, only when there are unread messages (section 5)               |
| Student trigger          | `&` (exam and PO threads only)                                                        |
| Tags in opdracht threads | `@` colleague and `#` observatie only; no students, no opgave or vraag tags           |
| Modal widths             | data modals grow with their content (decision 122; `README.md` 3.3)                   |

Why `&` and not `$`: `$` opens a formula in Typst, so teachers who write opdrachten type it all
the time and a message about an opdracht often names a formula. `&` almost never starts a word in
Dutch text and does not read as money. Both sit under Shift.

Why no opgave/vraag tags in an opdracht: opgaven and vragen are renumbered whenever the Typst
source changes and have no stable id, so a tag would silently point at the wrong question.
Teachers write "opgave 2" as plain text. Observaties linked to the opdracht have stable ids.

## 2. The thread (board 67, `BerThread`)

One component in every place. Width follows the place (380-420 px); compact density in tight
places (smaller avatars, icon-only trigger buttons).

- **Header:** "Berichten" (16/700), the exam badge and name (or the opdracht name, accent text),
  ✕ (`aria-label` "Berichten sluiten", Escape closes). Under it, with an eye icon, 12 px muted:
  who can read the thread, e.g. "Docenten van 3a nat en 3 nat cluster, sectie nat en wie getagd
  is" / "Docenten natuurkunde en wie getagd is".
- **List** (`role="log"`), oldest at the top, opens scrolled to the "Nieuw" divider:
  - day separators: "woensdag 2 december", "gisteren", "vandaag" (12, muted, thin lines);
  - **"Nieuw · 2 berichten"** above the first unread message: `--danger` text and a 1.5 px line
    (the text carries the meaning, not the colour);
  - **message:** avatar circle with the afkorting (32 px; 24 compact), name 13/700, optional role
    ("sectievoorzitter · getagd"), time, "(bewerkt 14:05)" italic muted (no history). Text 14/22,
    `pre-wrap` (Shift+Enter lines are kept), long messages wrap, never truncated;
  - **own messages:** "Jij · <naam>", avatar ring in the accent, background `#F2F6FD`
    (dark `#1F2A3C`); everything stays left-aligned (a thread between colleagues, not a chat);
  - **quote** (Reageer): a small grey box above the text with a reply arrow, the author (600)
    and the first line, one line with ellipsis;
  - **deleted:** the message keeps its place, name and time; the text becomes "Bericht
    verwijderd" (italic, muted, ⊘ icon); no menu. A quote of it shows "<naam> · Bericht
    verwijderd" in italics.
- **Message menu:** ⋮ (28 px, top right) appears on hover or focus-within and stays while open.
  Items: Reageer (everyone), Bewerken and Verwijderen (author only; Verwijderen in `--danger`).
  Only what the user may do is shown (decision 100; core enforces it).
- **Composer** (bottom, `--surface-2`-like footer):
  - a token input: free text with the tag chips inline (Backspace in an empty field removes the
    last chip); placeholder "Schrijf een bericht… (@ collega, # vraag, & leerling)" or, in an
    opdracht, "(@ collega, # observatie)";
  - trigger buttons under it: "@ Collega", "# Vraag of observatie" ("# Categorie" in a PO,
    "# Observatie" in an opdracht), "& Leerling" (not in an opdracht). Each inserts its trigger
    and opens the list;
  - hint "Enter verstuurt / Shift+Enter nieuwe regel" (hidden below 380 px), send button
    (accent, `aria-label` "Versturen");
  - **Reageer:** a bar above the input "Reageer op <naam> <eerste regel>" with ✕ ("Reageren
    annuleren", Escape);
  - **Bewerken:** the message gets an accent tint and ring; a bar "Bericht bewerken" with
    "Annuleren (Esc)"; the input holds the message with its chips; the send button reads
    "Opslaan".
- **Suggestion list** (`role="listbox"`, above the input, max 228 px, scrolls): a title with the
  query ("zoekt “II”"), sections, rows with a type icon, name and a sub line, the selected row
  tinted with an "Enter" hint, footer "↑ ↓ kiezen · Enter invoegen · Esc sluiten". "Geen
  resultaten voor “…”" when empty.
  - `@`: colleagues with afkorting and role; not-linked colleagues say "niet gekoppeld, leest mee
    na tag". Never yourself.
  - `#` exam: "Vragen" (number, points, RTTI) and "Observaties"; PO: "Categorieën" and
    "Observaties"; opdracht: only "Observaties van deze opdracht".
  - `&`: students of the linked groups with their group.

### 2.1 Keys

| Key                     | In the input                                                                 |
| ----------------------- | ---------------------------------------------------------------------------- |
| Enter                   | sends; with the list open it inserts the selected suggestion (Tab too)       |
| Shift+Enter             | new line                                                                     |
| ↑ / ↓                   | move through the list                                                        |
| Escape                  | closes the list; again: cancels Reageer or Bewerken; again: closes the panel |
| Backspace (empty input) | removes the last chip                                                        |

A trigger opens the list only at the start of the input or after a space (`a@b` does not).

### 2.2 Tag chips

Inline, 13 px, line height 20, radius 6, 1 px border, padding 0 6. Every kind has its own
trigger character in the label, so none relies on colour.

| Kind                  | Look (light)                                           | Click                               |
| --------------------- | ------------------------------------------------------ | ----------------------------------- |
| `@J. de Vries (VRI)`  | accent tint `#EAF1FC`, text `--accent-text`            | none                                |
| `@` you               | filled accent, white text                              | none                                |
| `#3`, `#II.2`         | `#F5F6F8`, border `#C9CED8`, text `--text`             | marks that column in the score grid |
| `#📏 Eenheden`        | as above, icon + name                                  | marks the observatie column         |
| `&Sem van den Dekker` | `#FCEEDF`, border `#F0D3B4`, text `#8A4510`            | none                                |
| removed target        | transparent, 1 px muted border, muted, line-through, ⊘ | none; tooltip says what was removed |

Dark: accent tint `#24324A` / text `#8DB6FF`; student `#43301E` / `#F4C595`; question
`#272C35` / border `#434A56`.

**Removed targets** (student left the school, colleague gone, question deleted, observatie
removed): the chip keeps the label stored with the tag at the time it was written, in the removed
style. So the message stores each tag as `{ kind, id, label }`. Open for core (step 48.2, with
the user): whether an exam question tag follows a renumbered question by id (then the label
updates) or always shows the stored label.

## 3. Placement

### 3.1 Score modal and PO score modal (A; boards 64, 69, 73)

- Header button **"Berichten"** (speech bubble, 32 px, secondary style) between the N-term
  stepper (PO: "PO bewerken") and ✕; with unread messages a red pill with the number
  (`aria-label` "Berichten, 2 ongelezen"); `aria-expanded`; pressed style (accent tint and
  border) while open.
- Opening shows a **380 px side panel** at the right of the modal body, between header and footer.
  It never covers a cell: the modal grows by the panel's width when the window allows it
  (decision 122); otherwise the grid narrows and scrolls horizontally with the sticky # and Naam
  columns. Width animates 300 ms; none with `prefers-reduced-motion`.
- Clicking a `#` question/observatie/categorie chip marks that column: header tinted with a 3 px
  accent top line, a 2 px accent band down the cells; the footer shows "Gemarkeerd: vraag 3 ✕".
  Clicking the chip again or the ✕ clears it. The marking is not stored.
- Opening the panel marks the thread read; the count disappears.

### 3.2 Opdracht preview panel (B1; boards 65, 73)

- Button "Berichten" with the count in the panel header, between "Openen in editor" and ✕.
- A **400 px drawer** slides over the rendered pages from the right, under the panel header,
  with a shadow; the pages do not move. Escape or ✕ closes it; it closes with the panel.

### 3.3 Opdrachten-editor (A; boards 65, 73)

- The AI rail gets a separator and a section "BERICHT" with a speech-bubble button (red pill
  with the count, `aria-pressed`).
- The right column (380 px) gets tabs **AI-assistent | Berichten** (with the count). One is
  shown at a time; the AI chat keeps its state while Berichten is open. The rail buttons and the
  tabs select the same thing.
- The thread fills the column under the tabs, without its own header.

## 4. Message button and menu (A with the filters of D; boards 66, 73)

- **Button:** 38 px (36 in the editor header), radius 10, speech bubble, left of the avatar in
  the tab bar and in the editor header. Unread: red pill top right with a 2 px surface ring and
  the number; 13 and more show "12+". 0 shows no pill. `aria-label` "Berichten, 3 ongelezen" /
  "geen ongelezen" / "meer dan 12 ongelezen". The user menu itself does not change.
- **Menu:** 440 px dropdown under the button (popover shadow), title "Berichten" and "3
  ongelezen"; filter chips **Alles · Ongelezen · Getagd (n)**; a list, newest first, scrolling
  (max 560 px):
  - row: the exam badge (type colours of `README.md` 2.5) or the opdracht icon; the name (bold when
    unread); time "10:42" / "gisteren" / "3 dec."; second line "<auteur>: <tekst>" (one line,
    ellipsis); "@ jij" chip when you are tagged; red pill with the unread count;
  - hover: `--surface-2`-like row; focus: 2 px accent ring (arrow keys move, Enter opens);
  - **privacy:** student chips in the preview text become "&leerling", because the screen may
    be on the digibord. Footer with a lock icon: "Getagde leerlingen staan hier als &leerling."
    (step 53, review 48 n8: a name typed as plain text does show; was "Leerlingnamen staan hier
    niet in de voorbeeldtekst."). No system notifications anywhere.
  - **empty:** icon, "Nog geen berichten", "Berichten bij toetsen, PO's en opdrachten verschijnen
    hier. Open een toets of opdracht en kies Berichten om er een te plaatsen."
- A click opens the thread at its place (step 48.4) and marks it read. Gast sees no button.

## 5. Cards (B; board 68)

Exam/PO card (`README.md` 4.7) and opdracht card (4.17): a red pill (24 px high, speech bubble +
number, white text) left of ⋮, **only when there are unread messages**; "@ 2" when you are
tagged. A click opens the thread directly (the card's own click still opens the overview).
Read threads show nothing.

## 6. Unread and read state

Per decision 102: the number counts messages by others since the user last opened the thread;
messages that tag the user count even when the user is not linked. Opening the thread (panel,
drawer, editor tab or the menu) marks it read.

## 7. Accessibility and motion

- Contrast ≥ 4.5:1 in both themes, including the chips and the white-on-`#B42318` pills.
- Never colour alone: counts are numbers, the Nieuw divider has text, chips have their trigger
  character, removed chips are struck through with an icon.
- Icon buttons have `aria-label`s; the list is `role="log"`, suggestions `listbox`/`option`
  with `aria-selected`, menus `menu`/`menuitem`, filter chips `tab`.
- Panel width, drawer slide and modal growth animate 250-300 ms; none with
  `prefers-reduced-motion`.
- Checked at 1366 × 768 and 1920 × 1080 (boards 64, 65, 73).
