<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Yearly update of the catalogues

Each July, when the new regelingen are out: the suggested onderwerpen, the examenprogramma's and the vakcodes
(M5 decisions 39-43, 81, 87, 90; M3 decision 60). It is an ordinary step: a branch, a commit per part, a PR, and it ships
as a normal release (`docs/release.md`) before the school year starts.

Nothing here changes what a school has made. A school's onderwerpen are its own; the app shows what is new or
ends as a badge (M5 decision 41).

## Who does what

| Part              | Claude Code                                                        | The user                                       |
| ----------------- | ------------------------------------------------------------------ | ---------------------------------------------- |
| Vakcodes          | runs the tool, lists what changed                                  | reads the list                                 |
| Examenprogramma's | runs the generator, compares with the law text, writes corrections | approves the corrections, answers what is open |
| Onderwerpen       | runs the comparison, reads every changed item, drafts names        | approves every new, renamed or ending name     |
| Release           | gate, PR, release notes                                            | merges and publishes                           |

Downloads (PDF, XML, the dataset) are untrusted and not ours to spread: a folder outside the repo, never a commit.

## 1. Vakcodes

1. `node tools/vakcodes/vakcodes.mjs --datum <year>-08-01` (Bijlage VI of the Regeling codetabellen, BWBR0048579). Always
   with the date: without it the tool takes the version that the manifest calls the latest, which can be an older one.
   Read "in force from" in the output, and compare it with the newest version on wetten.overheid.nl.
2. Read the diff of `assets/vakcodes/bijlage-vi.json`: new codes, first and last examenjaren.
3. A new or ended vak also needs a look at `tools/eindtermen/tabel.mjs` (next part).

## 2. Examenprogramma's

1. Is there a newer release of SLO's dataset (`slonl/curriculum-examenprogramma`)? Change `COMMIT`, `RELEASE` and
   `SHA256` in `tools/eindtermen/examenprogramma.mjs`, and run it. The commit and the release also stand in
   `THIRD_PARTY_LICENSES.md` (the attribution that CC BY asks for) and in `docs/archive/M5/notes/M5.2-catalogue.md`.
2. It stops at a programme it does not know (`tabel.mjs`), a correction whose old value has changed
   (`correcties.json`), and **an id of the shipped file that is gone**. A school may have linked to that id. Keep
   the item, or, when it has to go, confirm the id with the reason in `VERDWENEN` (`tabel.mjs`).
3. Compare with the law text: the Regeling examenprogramma's voortgezet onderwijs (BWBR0022061), the version in
   force on 1 August. What the law changed since the last version comes first. The method is in
   `docs/archive/M5/notes/M5.2-catalogue.md`, "Method"; every correction names the passage it rests on.
   The scripts are not in the repo. How it was done: download the XML of that version (its address is in
   `manifest.xml` of the BWB repository, as in `tools/vakcodes/vakcodes.mjs`), write out bijlage 1 or 2 as one line per list
   item with its opening sentence in front, pair each eindterm with the lowest list item of the same domein, in both
   directions, and read every difference in the law text itself.
4. A new programme beside an old one: two rows in `PROGRAMMAS`, with `vanaf` and `tm` in `EXAMENJAREN`, so each
   cohort keeps its own (M5 decisions 42, 43). The onderwerpen need a list for the new one.
   When a domein or subdomein of wiskunde or natuurkunde changed, run `node tools/eindtermen/onderwerpen.mjs` too.
5. Update `BRON.controle` (version, what was compared) and run `npm run notices`.

**Still to do, once:**

- [ ] **Before August 2027:** the new wiskunde vmbo, vakcode 1156 (Staatscourant 2026, 33642; M5 decision 81).
- [ ] The eindterm texts of the programmes not yet compared in full (M5 decision 87): havo except wiskunde and
      natuurkunde, the other vwo programmes, and the vmbo, which was compared roughly. The table in "Method" says
      which are done; tick them off there. A few vakken a year is enough.

## 3. Onderwerpen (wiskunde and natuurkunde, havo and vwo)

1. Download the syllabi of the newest examenjaar from examenblad.nl, and last year's: wiskunde A and B havo,
   wiskunde A, B and C vwo, natuurkunde havo and vwo. Wiskunde D has none. The CvTE marks changes in yellow and
   lists them in the foreword.
2. Make texts and compare, per programme:

   ```bash
   pdftotext -layout <file>.pdf <file>.txt
   node tools/eindtermen/verschil.mjs --programma wiskunde-b-vwo --oud <last year>.txt --nieuw <this year>.txt
   ```

   `--toon` adds the texts, on the screen only. Formulas come out of a PDF differently each year, so an item
   with a formula may be "gewijzigd" without a change: look in the PDF. Read the foreword and the yellow marks
   too; the tool only sees numbered items. "Gelijk" means that the letters, digits and signs of the PDF text are the
   same; a sign that `pdftotext` drops is not seen. The last lines name items that only the text or only the list has:
   a new item, a slip of the parser, or a footnote (natuurkunde havo B2.5 and B2.6).

3. Work through the list in `tools/eindtermen/onderwerpen-bron.json`:

   | The comparison says | Do                                                                                                                          |
   | ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
   | new                 | add the number to an onderwerp that covers it, or a new onderwerp (next free id, `vanaf`), or to `weggelaten` with a reason |
   | ended               | take the number out; an onderwerp without any left gets `tm`, and stays in the list                                         |
   | moved               | change the number                                                                                                           |
   | changed, unsure     | read both; keep the name if it still fits. Another subject: end the old one, add a new one                                  |

   `tm` is the last examenjaar with the old item, `vanaf` the first one with the new item. A number that moved is
   right for one of the two examenjaren only: take that of the newest syllabus (M5 decision 115).

   Change `items` (the count) and `syllabi` too: both examenjaren while every number is the same in the two, only the
   newest once one differs (M5 decision 115). The examenjaren also stand in
   `THIRD_PARTY_LICENSES.md` and in the test `crates/maatwerk-core/src/eindtermen/onderwerpen/tests.rs`. The source line in the app follows from `syllabi`;
   the user approved its words (M5 decision 90), so ask when they have to change.

4. `node tools/eindtermen/onderwerpen.mjs` checks the list and writes `assets/eindtermen/onderwerpen.json`. It stops when an
   item has no onderwerp, a name is over 40 characters or an id is gone or used twice. It lists the ids that got another
   name or place: the same subject in better words keeps its id, another subject needs a new one. An id is never used again;
   one that is removed for good goes into `verwijderd` with the reason. In a released version: `tm`, not `verwijderd`.
5. The user reviews the changed names.

**Rules for names:** our own words, short, as in the contents of a textbook (M5 decision 91); the same name for the
same thing in every list; no sentence of the syllabus, also not reworded (M5 decision 90).

## 4. Release

The gate, a PR, and a normal release. The release notes say per vak what is new and what ends.
