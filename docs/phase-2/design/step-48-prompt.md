# Claude Design prompt: Berichten (step 48)

The prompt the user gives Claude Design for the step 48 design round (PLAN-2 step 48.1, decisions
100-102, 118). The text between the lines is pasted as is.

---

We continue in the existing Maatwerk canvas (boards 1-63). Use its design system exactly: the
tokens, buttons, inputs, chips, modals, cards and the user menu of boards 1 Fundament,
4 Knoppen and 13 Scores, with the accent `blauw` and the light theme unless a board says
otherwise. Font `'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`, tabular numbers.
All UI text is Dutch, numbers use a decimal comma. All names are made up.

## The feature: Berichten

Teachers leave each other short messages ("berichten") on an exam, a PO or an opdracht. Each
exam or PO family (the original with its herkansingen and inhaal) has one thread, and so does each
opdracht. Rules the design must follow:

- **Who:** an exam/PO thread is read and written by the teachers of a linked group, the
  sectievoorzitter/-secretaris of the vak and the admin. A colleague who is tagged but not linked
  can read and reply too. An opdracht thread: the teachers of the opdracht's vak. The Gast
  account never sees berichten.
- **Shape:** one flat list per thread, oldest at the top, no nesting. "Reageer" on a message
  adds a new message with a small quote of the original (author + first line). Only the author
  edits or deletes. An edited message shows "(bewerkt)" with the time (no history). A deleted
  message keeps its place and shows "Bericht verwijderd", also inside quotes of it.
- **Tags** are structured, shown as chips inside the text:
  - `@` a colleague (name + afkorting, e.g. "@J. de Vries (VRI)"),
  - `#` a question (in an exam: "#3", "#II.2"; in an opdracht: an opgave or vraag) or an
    observatie (its emoji icon + name, e.g. "#📏 Eenheden"),
  - a student, with its own trigger: **`&` or `$`, not decided yet. Show `&` in some variants
    and `$` in others** and say which one you would pick and why.
  - Buttons under the input insert each trigger (for teachers who do not know them); typing a
    trigger opens a suggestion list (keyboard: arrows, Enter, Escape).
  - Clicking a `#` question or observatie chip in the score modal highlights that column in the
    grid. A chip whose target was removed (student, colleague, question) still shows its old
    label in a "removed" style.
- **Unread:** the number is the messages by others since you last opened the thread; messages
  that tag you count even when you are not linked. Opening the thread marks it read.

## What to design (three or four variants each)

Make one board per item, with three or four variants side by side (named A, B, C, D), each with
a short note on its trade-offs, and mark the one you recommend. The variants of item 1 and item 2
should come in matching pairs (variant A of item 1 goes with variant A of item 2), so a choice
there is one look.

1. **Thread in the score modal (board 13 Scores).** The modal is 1320 px wide, fixed height,
   grid centred, with a header row (title, badge, ?, undo, redo, ". → N", Toets bewerken, N-term
   stepper, close) and a footer bar (legend, save status). The thread must be reachable from the
   header and must not hide the score being typed. Ideas to explore (not limits): a side panel
   inside the modal that narrows the grid, a drawer over the grid, a popover from a header
   button, a dock at the bottom. Show the closed state (with the unread count on its button) and
   the open state. The same placement must also work in the PO score modal (board 18 POScores).
2. **Thread on an opdracht, in two places:**
   - the **preview panel** (board 58 OpdrachtenVoorbeeld: right half of the Opdrachten tab, with
     the rendered pages);
   - the **editor** (board 10 Editor, boards 59-63: it already has a 60 px rail on the far right
     with the AI assistant; a thread could be a second rail item next to "AI", or something else).
     Show how the thread and the AI chat coexist.
3. **Message button and its menu**, top right in the tab bar, next to the user avatar (board 1,
   user menu 3.6; also in the editor header, which has the avatar on the right). Red dot with the
   unread count (show 0, 3 and 12+). The menu lists the threads you can see, newest first, unread
   in bold: thread name (exam with its badge, PO, or opdracht), the last message (author, a line
   of text, time like "10:42", "gisteren", "3 dec."), and a mark when you are tagged. Show the
   empty menu ("Nog geen berichten") and a long one (scrolling). A click opens the thread at its
   place in the app (that navigation is built later; just show the hover/focus states).
4. **The composer and the message states** (inside the variants of item 1 or 2, or as a separate
   board): the input with the trigger buttons below it, the suggestion list for each trigger, the
   tag chips in the text, "Reageer" with the quote above the input (and how to cancel it), edit
   mode, the "(bewerkt)" mark, "Bericht verwijderd" (also inside a quote), the "Nieuw" divider
   above the first unread message, your own messages versus others', a long message, and the
   removed-target chip style. Show what Enter and Shift+Enter do. The menu per message
   (Reageer, Bewerken, Verwijderen) only offers what you may do.
5. **Cards:** propose whether the cards show a thread at all, per variant: the exam/PO card on
   Toetsen (boards 55, 56) and the opdracht card (board 58). Options include nothing, a marker
   only when unread, or a speech-bubble count. At least one variant shows "nothing".

## Example content (made up)

Exam "302 Toets H2" (SE-toets, nat, groups 3a nat and 3 nat cluster), you are "Docent van
Natuur (NAT)". Thread of about 8 messages over three days, for example:

- J. de Vries (VRI): "Vraag #3 was onduidelijk geformuleerd, zie de antwoorden van &Sem van den
  Dekker en &Lars 't Vos. Zullen we 1 punt extra geven?"
- you, replying with a quote: "Eens. @A. Bakker (BAK), wil jij de n-term ook bekijken?"
- A. Bakker (BAK, sectievoorzitter, not linked but tagged): "N-term op 0,5 lijkt me redelijk."
- an edited message "(bewerkt 14:05)", a deleted one, a quote of the deleted one, a mention of
  "#📏 Eenheden", a chip for a student who has since left the school.

Opdracht "Opdracht nat 3 (grid)": a shorter thread about a typo in "#Opgave 2" and a missing
answer for "#Vraag 2.3".

## Constraints

- Light theme for every variant; also one dark-theme frame per variant of items 1-3.
- Text contrast at least 4.5:1, never colour alone (the unread dot has a number, the "removed"
  chip has a strike-through or icon, not just grey), keyboard reachable, icon buttons labelled,
  a `prefers-reduced-motion` fallback for any slide or fade.
- Do not change the score grid itself, the tab bar layout or the user menu's content.
- Desktop only; check the layouts at 1366 × 768 and 1920 × 1080.
- Student names in a message are private: no previews in places other teachers or students could
  see (no system notifications).

---
