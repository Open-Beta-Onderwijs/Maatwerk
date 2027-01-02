# Manual test checklist (click-through)

For the user, on the portable exe and a **copy** of real data (never the live OneDrive folder,
never inside the repo). The automated tests run on synthetic fixtures and a mock backend; this
list covers what only the real app on a real Windows machine shows: OS dialogs, the clipboard,
opening PDFs, OneDrive timing, two teachers at once. Ids (`M-…`) are referenced from
`docs/archive/phase-2/parity.md`.

Report a difference with the id, what you did, what you expected (old app) and what you saw.
The log is in `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\logs\maatwerk.<date>.log`.

## Setup

1. Get the exe: CI artifact `maatwerk-windows-x64`, or `npm run build:exe` ->
   `target\release\maatwerk.exe`.
2. Copy the data folder, e.g. to `D:\maatwerk-test\data`. Point the app at the copy with
   `MAATWERK_DATA_DIR` and start it from that same PowerShell window:
   `$env:MAATWERK_DATA_DIR = 'D:\maatwerk-test\data'; .\maatwerk.exe`. Putting the exe next to
   the copy is not enough: a folder chosen earlier on this PC goes before `data\` next to the exe,
   so the app would open, and from 1.3 migrate, the real folder. Check first that the copy has its
   `config.json`: a wrong path starts a new, empty school there.
3. Keep the old app closed while testing on the same copy (old and new never share a folder).
4. The app converts no older folder any more (step 54b, M-MIG-6): open the copy with Maatwerk 0.47
   first, and a folder of the old app (v1) with 0.29 before that (`docs/archive/phase-2/cutover-runbook.md`).

## Short list for the release of 1.6.0

Ten tests on the real app that the automated tests cannot do; the rest of this file only when something looks wrong. Do them on a **copy**. Numbers 2
and 3 each need a fresh copy: after the first "Toch opslaan" the question does not come again. The others can share one.

1. M-TOE-33: no number changed.
2. M-SYNC-10: 1.5 next to 1.6 (needs a second PC, or a second Windows account with its own copy of the exe).
3. M-TOE-39: the question "Heeft iedereen Maatwerk 1.6?".
4. M-TOE-42: the rapport of an ordinary toets is the same.
5. M-TAX-1: the RTTI texts of the school.
6. M-TOE-37: Scores invoeren with two marks.
7. M-TOE-44: the rapport with two marks.
8. M-TOE-43: the rapport of the other kinds.
9. M-TOE-45: "Cijfer onder" with two marks.
10. M-GRP-8: the Groepsoverzicht with two averages.

## Migration to 1.3 (M-MIG13)

Each on a fresh copy of a folder of 1.2; keep a second copy to compare with.

**Short list for the release of 1.3.0** (the rest of this section and of the file only when
something looks wrong): M-MIG13-1, 2, 3, 4 and 7; M-ADM-5 and 6; M-LEER-5 and 6; M-GRP-4; M-TOE-2,
3, 5, 7 and 11. With a second PC also M-MIG13-5.

- [ ] **M-MIG13-1** Start 1.3: the screen "Maatwerk 1.3 werkt de gegevensmap bij" with five steps
      (the first takes about a minute), then "De gegevensmap is bijgewerkt" with the counts, the
      number of notices with the notices below it, and the list of old and new toetsnummers.
      "Verder naar inloggen" opens the login screen. Later the admin finds the same list, with
      the notices, in Instellingen › Snapshots.
- [ ] **M-MIG13-2** After it: the cards and Berichten show the new numbers (no rapport prints a
      toetsnummer); every groep, toets, observatie and opdracht is there under the right vak; the
      grades of a few students are the same as in 1.2. `snapshots\` has `voor-1.3 <date>.zip`.
- [ ] **M-MIG13-3** Close and start again: straight to the login screen.
- [ ] **M-MIG13-4** Start 1.2 on the migrated copy: it refuses the folder ("nieuwere versie van
      Maatwerk (schemaversie 5)"). With 1.2 open while 1.3 migrates: 1.2 becomes read-only.
- [ ] **M-MIG13-5** Two PCs start 1.3 at once on a shared copy: one migrates, the other says "Een
      collega werkt de map al bij" with the PC's name and goes on by itself. Afsluiten closes it.
- [ ] **M-MIG13-6** End Maatwerk in Task Manager during "Toetsnummers per categorie" and start it
      again: it goes on and ends as in 1 (a PC's own claim is not waited for).
- [ ] **M-MIG13-7** Restore one toets from `voor-1.3 <date>.zip` in Beheer › Gegevens: it comes back
      with its new number and vak.

## Start (M-START)

- [ ] **M-START-1** The window is titled "Maatwerk", 1280x800, no menu bar, Maatwerk icon in the
      taskbar. It cannot be made smaller than 900x600.
- [ ] **M-START-2** The startup screen shows the subjects; after picking one, the teachers of that
      subject and the admin badge (with photos). Picking a teacher asks the PIN (M-PIN) and then
      opens Leerlingen with the last-used year.
- [ ] **M-START-3** Unusable data folder: on a copy of a 1.3 folder change `"schema_version": 5`
      in `config.json` to `99`. Expect the screen "Maatwerk kan de gegevensmap
      niet openen" with "nieuwere versie van Maatwerk (schemaversie 99)", the folder, and
      "Opnieuw proberen". Fix the file, click the button: the app restarts and opens normally.
      Same with a folder on a disconnected drive (I/O advice about OneDrive).
- [ ] **M-START-8** First run (step 16a), on the **release** exe in an empty folder (no `data\`
      beside it, `MAATWERK_DATA_DIR` unset, no `local-config.json` in
      `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk`): the screen "Kies de gegevensmap". "Map
      kiezen…" opens a folder dialog; Cancel changes nothing. A folder with other files (e.g.
      Documenten) is refused with a Dutch reason. The shared folder holding `data\` is accepted:
      "Gegevensmap: …\data. Maatwerk start opnieuw…", the app restarts on that folder and the
      next start goes straight there. An empty folder is accepted and filled (admin account).
- [ ] **M-START-9** Rename the chosen folder while the app is closed, start: "Maatwerk kan de
      gegevensmap niet openen" with "Andere map kiezen…"; choose the renamed folder: the app
      restarts on it. With `MAATWERK_DATA_DIR` set to a missing folder the button is not there.
- [ ] **M-START-10** (review 16) "Over Maatwerk" shows the data folder and "Gekozen op deze
      computer." with "Andere map kiezen…"; choosing another folder restarts on it. Rename the
      chosen folder while Maatwerk is closed: the next start shows the error screen (not an
      empty school) and nothing is created at the old place.
- [ ] **M-START-4** No WebView2 (simulated), on the **perf** exe (`npm run build:perf`; a
      release exe removes the `WEBVIEW2_*` variables at start, security review 1.0 B1):

      ```powershell
      $env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER = 'C:\bestaat-niet'; .\target\perf\release\maatwerk.exe
      ```

      Expect exactly one Windows message box, "Maatwerk kan niet starten", with WebView2 install
      advice and a technical line (no English Tauri box first); no silent exit. The log file of
      that day has a "cannot start" line.

- [ ] **M-START-11** (security review 1.0 B1) On the **release** exe, DevTools stay closed:

      ```powershell
      $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'; .\maatwerk.exe
      ```

      The app starts normally; `http://127.0.0.1:9333/json/version` in a browser does not answer
      (`node tools/perf/measure.mjs --exe <release exe> ...` cannot connect).

- [ ] **M-START-5** Start without internet (Wi-Fi off): everything below still works (no CDN).
- [ ] **M-START-6** "Over Maatwerk" (startup screen, bottom left; after login: the title "Maatwerk"
      in the top bar) shows the version, a build such as `v0.2.0-parity-…`, the copyright line, the
      AGPL notice and the source link. "Licentietekst" and "Licenties van derden" show the texts.
      `LICENSE` and `THIRD_PARTY_NOTICES.txt` come with the CI artifact.
- [ ] **M-START-7** The release exe's windows ignore a dropped file (no navigation), and selected
      text in the editor can be dragged to another place (`M-OPD-6`).

## Leerlingen (M-LEER)

- [ ] **M-LEER-1** Year selector "Schooljaar:" switches the list; an empty year shows the "Voeg
      leerlingen toe of kies een ander schooljaar" hint.
- [ ] **M-LEER-2** "+ Leerling", edit (pencil), delete (bin, with confirmation;
      blocked when the student has data). Changes survive a restart.
- [ ] **M-LEER-3** "↑ CSV importeren" with a real export: same students as in the old app,
      accents and names with a tussenvoegsel intact.
- [ ] **M-LEER-4** Student name opens the profile: tabs "Cijferverloop" and "Analyse", year
      buttons, "Onderbouw"/"Bovenbouw", "Examendossier". Charts look as in the old app.
- [ ] **M-LEER-5** Filters (1.3) on Leerlingen, Groepen and Toetsen: pick a Schoolsoort, a Vak
      (a sectie with several), a Jaarlaag and "Eigen" on one tab; the other two have the same choice,
      and it is back after closing and starting Maatwerk. "Wis filters" clears it on all three. "Leerlingen zonder groep" is grey
      with "Eigen leerlingen".
- [ ] **M-LEER-6** Category headings (1.3) on Leerlingen, Groepen and Toetsen: order and names fit the
      school; fold one, "Alles inklappen", close and start again: they are as you left them. A student
      with two groups of the sectie stands under both, each card with the average of that vak;
      "Leerlingen zonder groep" at the bottom lists nobody who should not be there.

## Groepen (M-GRP)

- [ ] **M-GRP-1** "+ Groep" with jaarlaag, schoolsoort, vak and teacher chips; edit;
      "Groep verwijderen".
- [ ] **M-GRP-2** Group name opens its students: "Alles"/"Niets", toggling membership saves.
- [ ] **M-GRP-3** Group CSV and group assignment CSV import ("Importeren") with a real file.
- [ ] **M-GRP-4** Verzamelkaart (1.3) of a combination (vwo & gymnasium, wiskunde A & C): it names all
      its classes and counts every student once.

## Toetsen (M-TOE)

- [ ] **M-TOE-1** "+ Toets": steps 1 to 3 (since 1.5: M-TOE-12), "Opslaan". Edit and delete an exam ("Toets verwijderen" is blocked with
      resits).
- [ ] **M-TOE-2** "Scores invoeren": typing, arrows, undo/redo "↶ ↷", paste a range from Excel,
      "Berekend cijfer herstellen". Grades equal the old app's for the same scores (compare a
      few students, decimal comma).
- [ ] **M-TOE-3** "Overzicht openen": tabs "Resultaten", "Cijferverdeling", "Boxplot cijfers",
      "Vraaganalyse", "RTTI-analyse", "Onderwerpen" (since 1.5), "Observaties"; "0,5 punten"/"1 punt".
- [ ] **M-TOE-4** "Inhaal / herkansing toevoegen" and "Verzamelkaart bewerken": best attempt
      and history as in the old app.
- [ ] **M-TOE-5** "Rapport genereren" on a real class: the PDF viewer shows every page; zoom,
      zoom list, Ctrl+scroll, previous/next page. Compare a few pages with the old app's rapport
      (watermark, emoji medals, leeradvies text). Edit the uitleg and leeradvies (Instellingen › Taxonomieën)
      ("Kopiëren naar…", "Opslaan"); unsaved changes ask "Blijven bewerken"/"Toch sluiten".
- [ ] **M-TOE-6** "Afdrukken" in the rapport viewer: a copy appears in
      `rapporten\<schooljaar>\` **next to** `data\` (C18) named `<YYYY-MM-DD HHmm> Rapport <vak> <groep> <toets>.pdf`
      and opens in the default PDF app. A second print in the same minute gets ` (2)`.
- [ ] **M-TOE-7** "Opdrachten genereren": cut-offs, "Alles aan"/"Alles uit", "Antwoordsleutel",
      "Genereren" shows progress and then the merged PDF; "Afdrukken" copies and opens it
      (name has `Opdrachten`, or `Antwoordsleutel` for the key). With duplex, every student starts on an odd page.
- [ ] **M-TOE-8** (0.11) Toets with Soort Diagnostisch: grey badge and pill "Diagnostisch", "telt niet mee
      voor rapport of SE", Weging 0; the student's year average and trend ignore it; another soort
      brings the old Weging back in the same dialog.
- [ ] **M-TOE-9** (0.11) Nieuwe poging: Inhaal and Herkansing lock Beschrijving, Anders opens it;
      the observaties show locked. Change them on the original, with scores on an attempt: it asks
      first, and the attempt follows (also the overview).
- [ ] **M-TOE-10** (0.11) Overzicht openen on a test with attempts: a student who only made the
      resit shows the observaties ticked on that resit (B-05).
- [ ] **M-TOE-11** Groepen per toets (1.3): Toets bewerken of a few old toetsen ticks the groups that took
      it, and Scores invoeren shows only those; a group with scores is locked. A new toets ticks every
      group of its schoolsoort, jaarlaag and vak; untick one and it is not in Scores invoeren. A new
      rapport of an old toets has the same grades as in 1.2 and names the right group.
- [ ] **M-TOE-12** (1.5, stop 2 of M5.7) "+ Toets": fill in step 1, go to step 2, make three opgaven with "+ Opgave" and "Nieuwe
      opgave vanaf deze vraag", go back to step 1 and choose another nummering: nothing is lost. Save from step 2. Make another one
      with Soort PTA and one with "Alleen totaal". The badge is the one that the footer of step 1 named.
- [ ] **M-TOE-13** (1.5, stop 2 of M5.7) Toets bewerken of a toets **with scores**: note three grades first. Open it (on Gegevens en groepen), look
      at the three tabs and close: no question about unsaved changes. Change only the name and save: the grades are the same. A maximum cannot go
      below a score, a question cannot be removed, and a changed maximum asks first. An old toets that skips an opgave (I, III) shows as
      it was; splitting or merging an opgave keeps every score with its question.
- [ ] **M-TOE-14** (1.5, stop 2 of M5.7) A **family with a herkansing**: Toets bewerken of both has the shared fields locked, with the
      Verzamelkaart named; Naam and N-term can change. "Verzamelkaart bewerken" with another Soort reaches every attempt; put it back.
      Make a new poging (step 2 opens on Vragen) without and one with "Vragen van het origineel overnemen": the second has the same questions, points, RTTI and
      bonus, and changing it does not change the original.
- [ ] **M-TOE-15** (1.5, stop 2 of M5.7) A **combined toets** (wiskunde A & C, or havo / vwo): the vakken and groepen are right in
      Toets bewerken; a vak with scores is locked. Then a **toets with only a total**: the second tab is called Punten, and a poging takes its
      points over.
- [ ] **M-TOE-17** (1.5, stop 2 of M5.8) Toets bewerken of a toets **with scores**: note three grades. Link an onderwerp to one vraag, and one to
      several at once: no question about the scores, and the grades are the same. The first group of the picker is what the leerlijn has for the klas and
      periode. In a havo / vwo toets an onderwerp of both stands there once. A new poging with "Vragen van het origineel overnemen" has them too.
- [ ] **M-TOE-18** (1.5, M5.9) "Overzicht openen" of a toets of a havo/vwo klas, tab RTTI-analyse: "RTTI-verloop dit schooljaar" has only
      the toetsen that this klas takes, the same ones as the RTTI-verloop in the groepsoverzicht. No toets of only a havo or a vwo klas. A toets of
      the parallel class that a student of this klas made is there.
- [ ] **M-TOE-19** (1.5, stop 2 of M5.9) "Overzicht openen" of a toets with onderwerpen and scores, tab Onderwerpen. Calculate one onderwerp of one
      student by hand (point at the cell for the points): with Verdeelde punten a vraag with two onderwerpen counts for half at each. In a havo/vwo
      klas a havo student has "—" at an onderwerp of only vwo. The grades and the other tabs are the same as before. The headings of the table are
      slanted; a long name ends in "…" and its tooltip has all of it. With many onderwerpen the names stay when you scroll sideways.
- [ ] **M-TOE-20** (1.5, stop 2 of M5.9) As the voorzitter Instellingen › Eindtermen, the last card: choose "Volle punten". The tab Onderwerpen of the
      same toets (M-TOE-19) says "Volle punten" and has other percentages; no grade changed. Put it back.
- [ ] **M-GRP-5** (1.5, M5.9) A student who changed class (havo to havo/vwo, or wiskunde B to A) and has results of the earlier class. Groepsoverzicht of
      the new klas: Cijferverdeling, Boxplot and Niveau-analyse do not have the earlier toetsen and PO's, except those for the vak and all schoolsoorten of
      the new klas (a student from the parallel class); Resultaten and Observaties do, and the average is
      the same as before. The RTTI-verloop of a toets of the new klas does not have them either. The leerlingprofiel shows all of them.
- [ ] **M-GRP-6** (1.5, M5.11) Groepsoverzicht of a vmbo klas 3: the SE column is always there, also in a year without an SE-toets (then with "—"), as in klas 4. A havo
      or vwo klas 3, and a class with vmbo and havo together, has it only in a year with an SE-toets, as before. The averages are the same as before.
- [ ] **M-LLN-1** (1.5, M5.10) Leerlingprofiel of a student with a toets of an earlier periode that got a higher toetsnummer (added later). Cijferverloop, the
      card "Ten opzichte van het toetsgemiddelde" and the cards of Analyse have the toetsen of a school year by periode, then toetsnummer, as the columns of
      the groepsoverzicht. One without a periode stands last, also in the groepsoverzicht. No grade, percentage or average changed.
- [ ] **M-LLN-2** (1.5, M5.10) Leerlingprofiel, tab Onderwerpen, of a student with onderwerpen in toetsen of two school years: first this year,
      then Onderbouw or Bovenbouw (all years of that part). Add up one onderwerp by hand from the Toetsoverzichten (Verdeelde punten: a vraag with two onderwerpen counts
      half for each): points, percentage and number of vragen are the same. A diagnostische toets does not count. The line above the bars says Verdeelde or Volle
      punten, as the sectie chose.
- [ ] **M-LLN-3** (1.5, M5.10) The same tab of a student who went from havo to vwo: an onderwerp with the same name in both lists is one line in Onderbouw or Bovenbouw. An onderwerp that was
      copied and then got another name in one list has the name of the list of the student now.
- [ ] **M-LLN-4** (1.5, M5.10) A herkansing without onderwerpen that is the best poging: that toets does not count and the last line names it. After
      choosing onderwerpen for the herkansing it counts.
- [ ] **M-LLN-5** (1.5, M5.10) Archive an onderwerp that a toets uses, make a new one with the same name in the same list and use it in another toets.
      Toetsoverzicht and leerlingprofiel show one line; the picker in Toets bewerken offers only the new one.
- [ ] **M-LLN-6** (1.5, M5.10) Two PCs: keep the tab open on "Bovenbouw", scrolled down, while the colleague renames an onderwerp. The new name comes in;
      the choice and the place stay. Check the tab with the keyboard, in dark mode and in a narrow window.
- [ ] **M-LLN-7** (1.5, M5.10) A student of the bovenbouw with SE-toetsen of two school years, one with a herkansing: tab Onderwerpen, button SE. Only SE-toetsen
      count, of each the best poging; the same toetsen count in Bovenbouw. A student without SE-toetsen sees an empty text.
- [ ] **M-LLN-8** (1.5, M5.10) The same student, Cijferverloop, "Ten opzichte van het toetsgemiddelde", button SE: the SE-toetsen and SE-PO's of all years, with
      the school year in each row. Cijfer and average are the same as under the button of that year.
- [ ] **M-LLN-9** (1.5, M5.10) A student who went from havo to vwo (or back) with onderwerpen in both: tab Onderwerpen, Bovenbouw. The subdomeinen stand in the
      order of their code (C1, C2, C3, and C10 after C9), own domeinen (X1) after them.
- [ ] **M-LLN-10** (1.5, M5.10) A vmbo student of klas 3 or 4 with toetsen of klas 2 and 3: Cijferverloop opens on Bovenbouw. Klas 3 and 4 stand under Bovenbouw and
      klas 1 and 2 under Onderbouw, also in the tab Onderwerpen. A havo student of klas 3 opens on Onderbouw, as before. No grade or average changed.
- [ ] **M-LLN-11** (1.5, M5.11) Leerlingprofiel of a vmbo student in klas 3 who has an SE-toets of an earlier year, in a year in which the sectie has no SE-toets yet: tab
      Cijferverloop has the row "Examendossier (SE)" in "Gemiddeld cijfer per jaar", with the same average as the student card. Before 1.5 it came only in klas 4.
- [ ] **M-TOE-21** (1.5, stop 2 of M5.10) "Rapport genereren" of a toets with onderwerpen and scores: the block Onderwerpen under the Scoretabel. Calculate one
      onderwerp by hand from the Scoretabel above it: Jij with an empty vraag as 0, Gem. as the averages added up (with Verdeelde punten half of a
      vraag with two onderwerpen). In a havo/vwo klas a havo student has only the onderwerpen of havo, under the names of that list. The points in the
      header stand above the circles, also with an onderwerp of 25 points or more. With the numbering I1 or A1 the column Vragen has only the numbers.
- [ ] **M-TOE-22** (1.5, M5.10) The rapport of a toets without onderwerpen, of one with "Alleen totaal" and of a PO: no block, the same as in 1.3. "Rapport genereren"
      of a toets with many vragen and onderwerpen: the block goes on on the next page under a repeated heading.
- [ ] **M-TOE-23** (1.5, M5.11) Three archived onderwerpen with one name: make an own onderwerp, choose it for a vraag of a toets, archive it, and do this
      twice more with the same name in the same list, each for another vraag. With all three in the archive the tab Onderwerpen of the Toetsoverzicht, the
      rapport and the leerlingprofiel show one line, with the points of the three vragen together (Verdeelde punten: half of a vraag with two onderwerpen).
      No grade changed.
- [ ] **M-TOE-24** (1.5, M5.11) A toets of a havo/vwo klas with onderwerpen of several subdomeinen, one of them only in the list of vwo (C3 for example):
      Toetsoverzicht, tab Onderwerpen, and the rapport of a vwo student have the subdomeinen in the order of their code (C1, C2, C3, D1, and C10 after C9), own
      domeinen (X1) after them. The points and percentages per onderwerp are the same as before.
- [ ] **M-TOE-25** (1.5, M5.11) Rapport of a toets with one vraag that nobody in the class has a score for yet: in the Scoretabel "Gemiddeld" says "—" at that vraag, without a
      diamond; the other vragen are the same as before. Give one student `N` there: it says 0,0 with 0%, because `N` counts as 0 points.
- [ ] **M-TOE-26** (1.5, M5.11) "Rapport genereren" for the largest toets of the school that has onderwerpen (several classes at once): the viewer does not wait longer than for a
      toets of that size without onderwerpen. Compare the block Onderwerpen of two students with the Toetsoverzicht (point at the cell for the points).
- [ ] **M-TOE-16** (1.5) The first toets with a meerkeuzevraag, with onderwerpen, or with more than 10 opgaven, asks "Heeft iedereen Maatwerk 1.5?".
      After "Toch opslaan" Maatwerk 1.3 can only read the folder, and it does not ask again. Any save of a list, a leerlijn or an
      onderwerp is that first one, so do this last, with M-OPD-13, on a fresh copy (after M-TOE-17, M-OPD-12 and M-OPD-14).

- [ ] **M-TOE-27** (1.5, M5.12) Toetsen: open a verzamelkaart (the button on its lower edge) that stands at the start of a periode, on the first and on a later row. The blue
      outline does not run through "Periode 2". Also in the dark theme, and after making the window narrower.
- [ ] **M-TOE-28** (1.5, M5.12) Scores invoeren: overwrite a grade and point at it. The tooltip has the look of the app and says "Met de hand overschreven cijfer" with
      the calculated grade. It goes away while you type. Right-click puts the calculated grade back. Overwrite it again and press Delete with the pointer on
      the grade: the tooltip goes at once.
- [ ] **M-TOE-29** (1.6, M6.1) Toetsoverzicht of a toets with several toetsen before it, RTTI-analyse, and the Groepsoverzicht, Niveau-analyse: no dashed line
      of the RTTI-verloop runs through a percentage, in the light and the dark theme.
- [ ] **M-TOE-30** (1.6, M6.1) Toetsoverzicht, Vraaganalyse, of a toets with a vraag of one point: "1 punt". On Toetsen, Leerlingen and Opdrachten, with filters
      that leave one card: "1 toets van …", "1 leerling van …", "1 opdracht van …".
- [ ] **M-TOE-31** (1.6, M6.1) Toetsoverzicht, Resultaten: point at an overwritten grade, and go to it with Tab. The tooltip of the app says "Met de hand
      overschreven cijfer" with the calculated grade. In Scores invoeren the same tooltip comes when the arrow keys reach such a grade.
- [ ] **M-TOE-32** (1.6, M6.1) In a window with Opslaan at the bottom, cause an error (Leerling toevoegen, Opslaan without a leerlingnummer): the red message stands above the
      buttons, also in a window of 1024 px wide, and it stays until you close it.
- [ ] **M-TOE-33** (1.6, M6.2) No number changed: write down from Maatwerk 1.5 the average, SE and trend of three leerlingen, the average, SD and onvoldoendes of two
      toetsen and one groep, and the RTTI percentages of one leerlingprofiel. Open a copy of the same folder in 1.6: all the same, and nothing asks
      "Heeft iedereen Maatwerk 1.6?".
- [ ] **M-TOE-34** (1.6, **the build of M6.3**; from M6.4 the choices are open, M-TOE-38) An ordinary toets: open Toets bewerken, look at the greyed choices (Cesuur, OBIT, "Havo en vwo apart": they cannot be chosen,
      also not with Tab and Enter) and choose Opslaan. The grades are the same. "N-term" stands before its field, also in Nieuwe toets and Nieuwe poging.
- [ ] **M-TOE-35** (1.6, M6.3) Scores invoeren of an ordinary toets: enter scores, overwrite a grade, change the N-term with the buttons and with the arrow keys. All
      as in 1.5; the number of onvoldoendes above the groep follows the N-term. "Scores exporteren naar CSV" gives the same columns as 1.5.
- [ ] **M-TOE-36** (1.6, M6.3) Put a leerling in two groepen of one toets. In Scores invoeren a score typed in one row is in the other at once; undo changes both.
      Overwrite the grade in the second row: it stands in both.
- [ ] **M-GRP-7** (1.6, M6.3) Groep toevoegen, klas 4, Havo and Vwo: refused, with the mixes that are allowed. A groep that has this mix already can still be saved.
- [ ] **M-TOE-37** (1.6, M6.3; **on a copy or a synthetic folder:** the first save of such a toets
      raises the minimum version of the folder) A toets of a havo/vwo klas with Cesuur, "Havo en vwo apart" and OBIT: enter scores, open the bar with the
      norm, change a percentage, overwrite only the vwo grade, close and open again.
- [ ] **M-TOE-38** (1.6, M6.4) An ordinary toets in Toets bewerken: RTTI, N-term and "Eén cijfer" are chosen. Choose Cesuur and N-term again, change the
      name, Opslaan: nothing is asked and the grades are the same.
- [ ] **M-TOE-39** (1.6, M6.4, **on a copy:** it cannot be undone) The same toets with Cesuur, Opslaan: "Heeft iedereen Maatwerk 1.6?". Annuleren: nothing is
      saved and the window stays open. Opslaan, "Toch opslaan": saved. After that no toets asks it again. A 1.5 app on the same copy has the bar
      "Alleen lezen" (after a restart or the next sync).
- [ ] **M-TOE-40** (1.6, M6.4) Nieuwe toets for groepen with a havo/vwo klas: "Havo en vwo apart" is chosen by itself. With "Eén cijfer" it is an ordinary toets.
- [ ] **M-TOE-41** (1.6, M6.4) Toetsoverzicht of a toets with two marks: a column per mark, two histograms, a boxplot row per mark. "RTTI per cijfergroep" starts on Havo;
      with Vwo the groups and their sizes change. A toets with Bloom has the tab "Bloom-analyse", one with Geen has no such tab.
- [ ] **M-TOE-42** (1.6, M6.5) "Rapport genereren" of an ordinary toets that you have a rapport of from 1.5: print or open both next to each other. They are the same.
- [ ] **M-TOE-43** (1.6, M6.5) The rapport of each kind of toets, on a copy: OBIT or Bloom (the column, the uitleg and the two graphs have its levels), Geen (none of these),
      Cesuur, Goed per punt and Fout per punt (the sentence above the Scoretabel), "Alleen totaal". Print one in black and white: the levels can be told apart.
- [ ] **M-TOE-44** (1.6, M6.5) The rapport of a toets with two marks. A leerling of the havo/vwo klas reads both cijfers and sees two histograms; one of a havo or
      vwo klas that made the same toets reads one cijfer and sees one. Overwrite only the vwo cijfer: the rapport says which one is overwritten.
- [ ] **M-TOE-45** (1.6, M6.5) Opdrachten genereren of a toets with two marks: "+ Cijfer onder … toevoegen" gives a rule with the choice havo or vwo, and the list names the cijfer as the
      reason. Of a toets that had a rule "Cijfer onder 5,5" before it got two marks there are two rules; remove one, close and open: it stays away.
- [ ] **M-GRP-8** (1.6, M6.4) Groepsoverzicht of a havo/vwo klas with such a toets: both averages in the last columns, the switch Havo/Vwo starts on Havo and changes
      the cijfers and the arrows. In the jaarlaag overview a klas with two averages names the onvoldoendes of each. Make the window narrow: "onv.", then "h" and "v".
- [ ] **M-LLN-12** (1.6, M6.4) Leerlingprofiel of a leerling of that klas: a light bar for havo and a full one for vwo above one toets. A leerling without such
      toetsen has the profile of before.
- [ ] **M-CARD-6** (1.6, M6.4) The cards of that leerling, klas and toets fade between havo and vwo, all at the same moment; ordinary cards stand still. With
      "Animatie-effecten" off in Windows (Toegankelijkheid) each card shows both.

## Observaties (M-OBS)

- [ ] **M-OBS-1** "+ Observatie toevoegen", edit, delete (with confirmation); filters by
      schoolsoort, vak, jaarlaag.
- [ ] **M-OBS-2** (0.12) Toetstype: a new observatie is Toets; tick PO too, or only PO (never
      none). The filter chip "Alle toetstypes / Toets / PO" filters; PO observaties show a badge.
      Toets bewerken does not offer a PO-only observatie; an observatie a rubric uses keeps PO.

## Rubrics (M-RUB, 0.12)

- [ ] **M-RUB-1** As a teacher the tab Rubrics is between Toetsen and Observaties; the admin has no
      such tab. Cards show the categories, "n categorieën · n punten · bonus n".
- [ ] **M-RUB-2** "+ Rubric toevoegen": Opslaan stays grey until naam, schoolsoort, jaarlaag and
      every category (naam, levels with uitleg) are right. Make two levels start at the same
      number, and leave a score uncovered: the red line names both, the number row marks the gap.
- [ ] **M-RUB-3** Save the first rubric on a copy of the data: `school.json` `minAppVersion` is
      now 0.12.0, and Maatwerk 0.11 on that copy opens read-only.
- [ ] **M-RUB-4** Dupliceren opens "Nieuwe rubric" with "(kopie)"; saving adds a second card.
      Delete an unused rubric (confirm). A rubric in use (from 0.13, PO's) shows "In gebruik bij
      n PO's" and cannot be deleted; its maxima and soort are locked in the editor.
- [ ] **M-RUB-5** `maatwerk-cli rubric check <data>` lists every rubric with its use and errors.

## Praktische opdrachten (M-PO, 0.13)

- [ ] **M-PO-1** Toetsen > "+ PO": the Rubric list shows only rubrics of the vak with a
      chosen schoolsoort and the jaarlaag; the preview shows the categories and "Cijfer = 10 ×
      punten ÷ n". Verder: the students of all matching classes (filter chips per class).
- [ ] **M-PO-2** Put students of two classes in one projectgroep (click and drag), one alone,
      "Willekeurig indelen…" the rest, leave one empty group: Opslaan. The card: striped badge,
      "n projectgroepen", the rubric line; `school.json` `minAppVersion` is 0.13.0 and Maatwerk
      0.12 on that copy opens read-only. The rubric shows "In gebruik bij 1 PO".
- [ ] **M-PO-3** ⋮ > Projectgroepen: move, rename, remove; ⋮ > PO bewerken: change naam, periode,
      rubric. (From 0.14 Scores invoeren and Opdrachten work, from 0.15 Rapport genereren.)
- [ ] **M-PO-4** ⋮ > Herkansing toevoegen: the groups are copied; take one student out; Opslaan:
      a card with 2 pogingen, the original's groups unchanged.

## PO beoordelen (M-POB, 0.14)

- [ ] **M-POB-1** ⋮ > Scores invoeren on a PO: one block per projectgroep (heading, Beoordelen,
      status), slanted category headings with their max, Punten, Groep ±, Eigen ±, Cijfer; the
      unplaced students last without a grade. Projectgroepen and PO bewerken open on top; after
      a change there the table shows it.
- [ ] **M-POB-2** Beoordelen (or double-click a row): move each slider; the level cards holding
      the value light up; Wissen empties a category. Tick category and general observaties, write
      comments, add a group line −0,5 and an own line +0,3: the footer grades follow
      (rubric grade + lines, between 1,0 and 10,0). A value like 0,25 is marked red.
- [ ] **M-POB-3** Wait 10 s: "Automatisch opgeslagen · hh:mm"; Volgende/Vorige and ✕ save too. The
      table shows the new grades; every member's score file has the same category scores and
      `po` entry, own lines only in their own file; `school.json` `minAppVersion` is 0.14.0 and
      Maatwerk 0.13 on that copy opens read-only.
- [ ] **M-POB-4** Two PCs: both open the same projectgroep; save on PC 1, then change something on
      PC 2: PC 2 says a colleague changed it, saves nothing and reloads.
- [ ] **M-POB-5** ⋮ > Projectgroepen: move a graded student to another graded group: after the
      warning they have the new group's scores and lines, their own lines kept. The student and
      group cards and the profile include the PO grade (weging as set).
- [ ] **M-POB-6** ⋮ > Opdrachten genereren on a PO: the rubric's general and category observaties
      are listed; students with a ticked observatie get its opdrachten.

## PO rapport (M-POR, 0.15)

- [ ] **M-POR-1** ⋮ > Rapport genereren on a graded PO: one PDF with every graded student, by
      class then achternaam. Above it: "Geen rapport voor niet ingedeeld in een projectgroep: …"
      and/or "nog geen cijfer: …" when there are such students. A PO without any grade shows a
      short reason and no PDF.
- [ ] **M-POR-2** Page 1 of a student in a projectgroep: "Beoordeling <vak> <PO>", "<klas> —
      <naam> (<nr>)", the sentence with points, percentage, the group grade and the final grade
      in bold; the projectgroep's names with classes (the student first); the Scoretabel
      (B / D, lollipop, Gemiddeld; no Totaal row) and its footnote; Bonus / malus (red minus, green
      plus); Opmerking van de docent. Compare the numbers with Scores invoeren.
- [ ] **M-POR-3** The category pages: per category the level cards, the levels holding the score
      outlined in blue (two when levels overlap), "bonus"/"diagnostisch", the comment and the
      observaties with Leeradvies; Algemene observaties last. No category is split over two
      pages. A projectgroep of one: "Je hebt …", no projectgroep line.
- [ ] **M-POR-4** Afdrukken: duplex, every student starts on an odd page (an empty page pads);
      the footer counts the student's own pages; the watermark as on the toets rapport.
      The copy in `rapporten\<schooljaar>\` is named `… Rapport nat <klas> <PO>.pdf`.

## Splash and login (M-LOG, 0.17)

- [ ] **M-LOG-1** Start the exe: no white flash; the splash (wordmark, moving bar, "Gegevens
      laden…", version at the bottom) shows until the sectie tiles are there. On a slow PC or a slow
      network share it stays longer; on a fast one it may only flicker.
- [ ] **M-LOG-2** Login: the tiles become a strip at the top when a sectie is chosen, the users fade in per
      group; clicking the chosen tile again goes back. A user: the avatar flies to the left of the
      PIN block; "← Andere gebruiker" (or Escape) flies it back. First login: two fields, the
      recovery codes for the admin. Windows "Animaties weergeven" off (reduced motion): fades only.
- [ ] **M-LOG-3** Keyboard only: Tab to a tile, Enter, Tab to a user, Enter, type the PIN, Enter.
- [ ] **M-LOG-4** User menu > Foto wijzigen with a wide photo (not square): drag the square,
      scroll to zoom, Opslaan; the top bar, the login screen and the editor show the new photo;
      the file is `afbeeldingen\<gebruiker-id>.jpg`. Verwijderen shows the initials again.

## Cards (M-CARD, 0.18)

- [ ] **M-CARD-1** Leerlingen as a teacher on a copy of real data: cards per class; the year
      average, "laatste" and the trend arrow match the profile (Cijferverloop) of a few students;
      "laatste" is the highest toetsnummer in the last periode with a grade;
      years 4-6 alternate "laatste" and "SE" in step on all cards (and show both with Windows
      animations off). A long list scrolls smoothly; the grades fill in without the list moving.
- [ ] **M-CARD-2** Groepen: mean ± SD and % onvoldoende match the group overview's GEMIDDELDE
      row; upper-school groups show "SE … · R …". The whole card opens the overview; the
      Periode headers have a line after them (V-02).

- [ ] **M-CARD-3** Toetsen on a copy of real data (M3.4): the badge has two halves; Toets bewerken shows
      the groups that take the exam, a group with scores has a lock. Untick a group without scores:
      it is gone from Scores invoeren and the grades stay the same. A student who left the groups
      keeps the grade on their own page but no longer counts on the card (M3 decision 98).
- [ ] **M-CARD-4** (1.5, M5.11) Leerlingen and Groepen, vmbo klas 3 with SE-toetsen: the student cards show "laatste" and "SE" in turn and the group card "SE … · R …", as in
      klas 4. Calculate the SE average of one student by hand. A havo or vwo klas 3 shows no SE, and in klas 4 to 6 every SE average is the same as before.
- [ ] **M-CARD-5** (1.5, M5.11) A klas 3 with vmbo and havo together, or a Verzamelkaart of both: the vmbo students have the SE average on their own card, the card of the
      class (and the Verzamelkaart) does not show it, and the havo students do not have it.

## Beheer (M-BEH, 0.19)

- [ ] **M-BEH-1** Gebruiker bewerken: a swatch changes the ring; a wide photo cropped and saved
      shows on the Gebruikers card, at login and in the top bar. A new user with a photo: the file
      in `afbeeldingen\` has the user's id as its name.
- [ ] **M-BEH-2** School: Logo wijzigen and Watermerk wijzigen; the watermark in the corner changes
      at once and is inverted in the dark theme.
- [ ] **M-BEH-3** Gegevenscontrole on a copy with a broken file: a FOUT card; "Map openen" opens
      the right folder in Verkenner / Finder.
- [ ] **M-BEH-4** Instellingen: the snapshot list shows the kinds; "Map openen" opens `snapshots`.
      CSV import: "Voorbeeld opslaan…" writes a file that Excel opens and that imports back.
- [ ] **M-BEH-5** (1.6, M6.1) Instellingen: change something, choose Opslaan and at once another item of the menu or another tab. Maatwerk goes there after the
      save, without a question. Change something and close the window: Maatwerk asks first.

## Opdrachten and the editor (M-OPD)

- [ ] **M-OPD-1** "+ Opdracht toevoegen" creates the folder `opdrachten\<id>\` with
      `opdracht.json`, `opdracht.typ` (base template), `main.typ` and `lib.typ` (C14). "Kopiëren"
      copies the folder, images included ("Opdracht gekopieerd als …"); delete removes the folder.
      `typst compile main.typ` (plain Typst CLI 0.15) in an opdracht folder makes a PDF.
- [ ] **M-OPD-2** Opening an opdracht shows the editor with the preview. Typing updates the
      preview within a moment (only the changed pages redraw; the scroll position stays);
      toolbar buttons insert their markup; Ctrl+scroll zooms the preview. A Typst error is
      underlined in the text with a red mark in the gutter (hover shows the message), "Fout bij
      renderen" shows it with file, line and column, and the preview keeps the last good version.
      While typing, a new error appears only after a short pause (half a second); fixing it
      removes the underline at once. Saving does not hide the error message.
- [ ] **M-OPD-3** Autosave: type, wait a second, close with "Maatwerk": reopening shows the edit.
      Close right after typing: the last edit is kept too.
- [ ] **M-OPD-4** "Figuur toevoegen" -> "📂 Van schijf kiezen…": the Windows file dialog shows
      image types; pick a PNG, a JPG with an accented name (`één foto.jpg`) and an SVG. Name
      form with "afbeelding-N", "Invoegen"; the same name again offers "Overschrijven". The
      image shows in the preview and in `opdrachten\images\<id>\`. An image of 10+ MB (phone
      photo) still works.
- [ ] **M-OPD-5** "📋 Plakken van klembord" and Ctrl+V in the text after copying a screenshot
      (Win+Shift+S) and after copying an image in a browser: a PNG is saved and inserted. With
      text on the clipboard: a clear message, no crash.
- [ ] **M-OPD-6** Drop an image file on the editor: nothing happens (the old app replaced the
      window with the file, quirk U20). Select text in the editor and drag it to another place:
      it moves.
- [ ] **M-OPD-7** Editor help (Step 8b): typing `#tab` offers `table` (Enter inserts it with the
      cursor between the brackets); Ctrl+Space anywhere offers completions; hovering `#figure`
      shows its description; Ctrl+click (or F12) on a name defined with `#let` selects its
      definition, also in `lib.typ` (e.g. on `vraag`).
- [ ] **M-OPD-8** Preview sync: moving the cursor to a paragraph further down scrolls the preview
      there and marks the line briefly; clicking text in the preview puts the cursor on it (text
      from the header switches to `main.typ`). Works after an error is fixed; while there is an
      error, a click does nothing.
- [ ] **M-OPD-9** Tabs `main.typ` / `lib.typ`: the yellow warning shows; "Bekijk verschillen"
      (on every existing copy, also an unchanged one: "Geen verschillen") lists your changes
      against the standard version, including edits not saved yet; "Herstel standaardversie"
      asks first in the app's own dialog ("Annuleren" changes nothing), then replaces the text
      and the file, and Ctrl+Z brings your version back (saved again). An
      opdracht folder with an unchanged `lib.typ` from an older Maatwerk is updated silently when
      the editor opens; a changed older one shows "Er is een nieuwere versie van lib.typ".
- [ ] **M-OPD-10** "Vragen: n · p" in the preview bar: the list shows every vraag as on the
      answer key (1, 2a, 2b), its punten and answer, and the total; clicking a row scrolls the
      preview to it. An opdracht without vragen, a vraag without punten or answer, or a vraag
      outside an `#opgave` shows a warning in the list.
- [ ] **M-OPD-11** Time limit: as admin set Instellingen > Editor to 2 seconds, open an opdracht
      and add `#for i in range(50000000) { }`: after about 2 s the editor says "Het compileren
      duurde langer dan 2 seconden …", the preview stays; remove the line: the preview updates
      again. Set the limit back to 30.
- [ ] **M-OPD-12** (1.5, stop 2 of M5.8) Opdracht bewerken: link two onderwerpen and save; the card names them. Change only the
      description and save: they are still there. "Versie toevoegen" gives the new version the same ones. On an opdracht shared with another sectie,
      log in as a teacher of that sectie: the first ones are grey without ✕, and stay after a save. Filter on Onderwerp and on "Periode in de leerlijn".
- [ ] **M-OPD-13** (1.5, stop 2 of M5.8) With Maatwerk 1.3 open on the same copy: after the first save with onderwerpen 1.3 can still
      open the opdrachten, toetsen and grades, and says that it can only read. Nothing in the folder changes when 1.3 is closed.
- [ ] **M-OPD-14** (1.5, stop 2 of M5.8) Instellingen › Eindtermen: click an onderwerp that is linked. Under it stand the toetsen with their
      vragen (also of a poging and of an earlier schooljaar) and the opdrachten with their version. As a docent the same names are there to read.

## Eindtermen en leerlijn (M-EIN)

- [ ] **M-EIN-1** (1.5, M5.12) Instellingen › Doorlopende leerlijn: in a hoofdstuk that has onderwerpen of several subdomeinen of one domein, each onderwerp stands on a
      coloured chip that you can tell from the white behind it: blue for Introductie, teal for Eigen, dashed for Herhaling. Also in the dark theme.

## Taxonomieën (M-TAX)

- [ ] **M-TAX-1** (1.6, M6.5) Instellingen › Taxonomieën as voorzitter: the RTTI texts are those of RTTI-uitleg in 1.5, in every jaarlaag. Change one sentence, Opslaan:
      it is on the rapport of a toets of that jaarlaag, and the other texts did not change.
- [ ] **M-TAX-2** (1.6, M6.5) Choose OBIT at "Staat voorop", Opslaan: nothing asks "Heeft iedereen Maatwerk 1.6?", and Nieuwe toets has OBIT chosen already. A 1.5 app on
      the same copy can still save.
- [ ] **M-TAX-3** (1.6, M6.5) OBIT and Bloom have texts before anyone wrote them, and the rapport uses them. "Kopiëren naar…" copies a part to other jaarlagen.

## Demo and README (M-DEMO)

- [ ] **M-DEMO-1** (1.5, M5.12) Open the online demo after the release (before it: `npm run build:demo -w ui` and a preview). Havo 1, "1.1 Getallen": the tab Onderwerpen has results,
      "Rapport genereren" shows the block Onderwerpen, and Instellingen › Eindtermen and Doorlopende leerlijn are filled. Only students with "N" at the last
      two vragen have the observatie "Tijd niet goed verdeeld".
- [ ] **M-DEMO-2** (1.5, M5.12) Read the README on GitHub: ten images in the order Toetsen to Doorlopende leerlijn, all readable without a click, also on a phone.
- [ ] **M-DEMO-3** (1.6, M6.5) The demo as Docent, "Wis filters": "2.2 Lineaire verbanden" of havo/vwo 2 has two cijfers, "3.2 Kwadratische formules" of havo 3 has the tab
      OBIT-analyse and "3.4 Goniometrie" a Cesuur. "Rapport genereren" shows a sample of the same kind, also of a PO.

## Gebruikers and School (admin) (M-ADM)

- [ ] **M-ADM-1** "+ Gebruiker toevoegen" with a JPG/PNG photo, edit, "Gebruiker
      deactiveren"/"activeren"; the startup screen follows. The photo shows the same on the login
      badge, the top-bar badge and the Gebruikers card (Step 7b; group cards list names only).
      Editing a user who has a PIN keeps the PIN (log in as that user afterwards).
- [ ] **M-ADM-2** School: edit naam/ondertitel/motto, schoolsoort buttons, logo (PNG/JPG/SVG)
      and watermark (SVG). A `.bmp` logo gets "Bestandstype .bmp wordt niet ondersteund". The
      rapport (M-TOE-5) shows the new watermark; the logo shows only on this page.

- [ ] **M-ADM-3** Instellingen › Vakken: "+ Uit vakcodetabel…" (search, both tabs, "Meer tonen"), "+ Eigen
      vak…", ⋮ › Bewerken and Verwijderen; a vak in use cannot be removed.
- [ ] **M-ADM-4** Instellingen › Secties: a new sectie with an emoji gets a vak; the order of the vakken,
      voorzitter and secretaris are saved with "Opslaan"; the login screen shows the new tile. Only an
      empty sectie can be removed.
- [ ] **M-ADM-5** Instellingen › Combinatievakken / -groepen, as admin and as voorzitter: "Accepteren" after
      the migration. Combine two schoolsoorten that both have toetsen this school year: the list shows
      the old and new numbers; "Annuleren" changes nothing; "Opslaan en nummeren" gives the toetsen
      their new number. Scores, linked toetsen, herkansingen and Berichten are still there. An earlier
      school year keeps its numbers.
- [ ] **M-ADM-6** Groepen: the bar "Van … groepen is het vak onbekend" opens Groep bewerken; after a vak is
      chosen the group is gone from the bar.
- [ ] **M-ADM-7** Combine wiskunde A and C, then tick a student of an A group in a C group (Groep bewerken):
      a notice names the student and both vakken, and nothing is saved. Untick A as well: it saves. A
      groepsindeling CSV with such a student lists and skips them and imports the rest.

## Accounts, roles, snapshots (Step 7b: M-PIN, M-VZ, M-SNAP)

- [ ] **M-PIN-1** First login of a teacher: "Welkom, …", choose a PIN. `1234` and two different
      PINs are refused with a Dutch message. After that the next login asks the PIN.
- [ ] **M-PIN-2** Wrong PIN twice: "Onjuiste pincode. Probeer het over 2 seconden opnieuw.", the
      button is grey meanwhile; the waits grow (4, 8, … s, at most a minute). Another teacher can
      log in at once. A restart clears the waits.
- [ ] **M-PIN-3** The admin's first login shows ten recovery codes. "Verder" stays grey until "Ik
      heb de codes bewaard" is ticked. "Afdrukken" prints only the codes; "Opslaan als…" writes
      a `.txt`. `gebruikers\admin.json` holds `pinHash` and `recoveryCodeHashes` (`$argon2id$…`),
      never the PIN or a code.
- [ ] **M-PIN-4** Admin: "Pincode vergeten?" with a code (dash and case do not matter) and a new
      PIN logs in. The same code a second time: "Onjuiste herstelcode." Badge (top right) >
      "Nieuwe herstelcodes" asks the PIN and shows ten new codes; the old ones no longer work.
- [ ] **M-PIN-5** Badge (top right) > "Pincode wijzigen" (current PIN, new twice); "Uitloggen"
      goes back to the login screen.
- [ ] **M-PIN-6** Admin > Gebruikers > "Pincode resetten" on a teacher: that teacher chooses a new
      PIN at the next login; the card says "Nog geen pincode". On a second PC the teacher's open
      login dialog still accepts the old PIN only until the reset has synced.
- [ ] **M-PIN-7** Lost everything: `maatwerk-cli admin reset-pin <copy>\data`; every admin
      chooses a new PIN and gets new codes. `maatwerk-cli admin list <copy>\data` lists the admins
      with id, name, actief/inactief and PIN state. With `--user <id>` only that admin, who is made active
      again if deactivated (`docs/admin-procedures.md` section 3).
- [ ] **M-PIN-8** Several admins (1.2): Gebruikers > "+ Beheerder toevoegen" with a temporary
      PIN. The login screen shows a tile per active admin. The new admin's first login asks a PIN
      of their own (the temporary one again is refused), then shows ten recovery codes; the card
      loses "Tijdelijke pincode". "Pincode resetten" on another admin asks a temporary PIN, with
      the same first login. Deactivating the only admin with a PIN of their own is refused;
      deactivating yourself asks first and logs out.
- [ ] **M-VZ-1** Admin > Gebruikers > Sectievoorzitters: pick a nat teacher. On the login screen
      (vak Natuurkunde) a square "Sectievoorzitter" badge appears after the teachers; other vakken
      show none. It asks that teacher's PIN; the top-bar badge is square.
- [ ] **M-VZ-2** As sectievoorzitter, Groepen shows a pen on the nat groups only: name, jaarlaag,
      schoolsoort and vak are grey; students in/out and Docent(en) can change; no delete, no new
      group. The saved group's `_meta.updatedBy` is the teacher. Logged in through the teacher's
      own badge: no pen.
- [ ] **M-SNAP-1** Start the app on a test copy: within a minute `data\snapshots\<datum tijd>.zip`
      appears (the log says `snapshot: Written`); a second start the same day writes none.
      Instellingen lists it. Two PCs starting together write one zip.
- [ ] **M-SNAP-2** Instellingen: interval 1 hour, daily 2, weekly 0, monthly 0, "Opslaan"; with
      older zips copied in (rename them to older dates), the next due start keeps the newest two
      days only.
- [ ] **M-SNAP-3** Edit a user file by hand, Gegevenscontrole > "Herstellen uit snapshot": the
      dialog names the snapshot date; afterwards the file is as in the zip and the line is gone.
- [ ] **M-SNAP-4** Measure on the real copy: zip size and time (log line), and the size of
      `fotos\`, to decide whether photos go into snapshots (PLAN Step 7b).
- [ ] **M-PERF-1** Speed on the real copy (Step 7c, budget < 100 ms). In a dev checkout run
      `node tools/perf/measure.mjs --data <copy>\data --subject <vak> --user <id> --pin <PIN>`
      with a teacher of the copy (without `--user` it takes the first teacher; one without a PIN
      gets `12345` on the copy), and once more as the admin with
      `--admin 1 --tabs leerlingen,groepen,gebruikers --exams 0`. It logs in through the UI and
      prints the times: add them to `docs/perf.md` without names. By hand: switching tabs back
      and forth shows the list at once; "Scores invoeren" shows the first group at once, the
      others follow within a second.
- [ ] **M-PERF-2** After a colleague's change (second PC) to a student, group or score, the
      changed tab shows it when you come back to it; a Jaarlaag change on one tab applies on
      the others too.

## Two teachers at once (M-SYNC)

Run two copies on two machines (or two Windows accounts) on the **same** test folder, synced
through OneDrive or a network share.

- [ ] **M-SYNC-1** Presence: teacher B sees A's badge (green when active, orange when idle) on the
      exam card ("<naam> werkt hierin") and in the score grid ("heeft dit scorescherm open", or
      "heeft de afgelopen 2 minuten scores ingevoerd"); closing A's window marks A offline
      shortly after.
- [ ] **M-SYNC-2** A enters scores; B's open score grid updates the row and flashes it. A adds an
      exam; B gets the toast "Nieuwe toets toegevoegd".
- [ ] **M-SYNC-3** Both edit the same student/group/exam modal: the second save shows "gewijzigd
      door … wordt opnieuw geladen" or "Niet opgeslagen: dit is intussen … gewijzigd", never a
      silent overwrite.
- [ ] **M-SYNC-4** Switching the year in one app: changes in that year from the other app arrive.
- [ ] **M-SYNC-5** Both open the same opdracht in the editor; A types and waits for "Opgeslagen",
      then B types: B sees "Intussen gewijzigd door een collega" and A's text is not overwritten.
      "Hun versie laden" shows A's text; "Mijn versie bewaren als kopie" makes "<naam> (kopie)"
      with B's text (C17).
- [ ] **M-SYNC-6** Two admins edit the same user (Gebruikers) or the same school field: the second
      save is refused with "intussen … gewijzigd" (C16).
- [ ] **M-SYNC-7** Two admins on two PCs (1.2): A adds admin C; B sees C's tile and card after the
      sync; a teacher's Bericht to de beheerder reaches A, B and C in one thread. A and B each deactivate the other at the same moment
      while offline (OneDrive paused), then resume: note what remains. If no active admin is left,
      `maatwerk-cli admin reset-pin <copy>\data --user <id>` lets that admin in again with a new
      PIN and new recovery codes.
- [ ] **M-SYNC-8** (1.5, M5.12) Two PCs with 1.5 in one folder. A (voorzitter) has Instellingen › Eindtermen open, B (secretaris) too: A adds an onderwerp, B gets the bar with
      "Opnieuw laden" and keeps what B was typing. Then both change the leerlijn of the same vak: A moves one hoofdstuk, B another. After the sync both
      changes are there. Both rename the same hoofdstuk: the second save is refused and the window stays open.
- [ ] **M-SYNC-9** (1.5, M5.12) PC A has 1.5, PC B 1.3, in one fresh copy where nothing of 1.5 was saved. Both save scores: that works. A links an onderwerp to a vraag: the
      question "Heeft iedereen Maatwerk 1.5?" comes. After "Annuleren" B can still save. After "Toch opslaan" and the sync B has the bar "Alleen lezen", also
      while B had Scores invoeren open: the next score is refused with a message and nothing of A is lost. Start 1.5 on B: B can save again.
- [ ] **M-SYNC-10** (1.6, M6.5) PC A has 1.6, PC B 1.5, in one fresh copy where nothing of 1.6 was saved. Both save scores of an ordinary toets: that works, also after A chose
      "Staat voorop" and wrote texts for OBIT. A makes a toets with two marks: the question "Heeft iedereen Maatwerk 1.6?" comes. After "Annuleren" B can
      still save. After "Toch opslaan" and the sync B has the bar "Alleen lezen", also with Scores invoeren open: the next score is refused with a message and nothing of A is lost.
      B opens that toets: it shows other cijfers (the N-term) and no analysis per level. Start 1.6 on B: B sees what A sees and can save again.

## Data format v2 (M-MIG)

M-MIG-1..3 are for Maatwerk 0.29 (the v1 conversion went at 1.0, step 39a). From 1.0 (step 54b)
no folder is converted: M-MIG-6 replaces them.

- [ ] **M-MIG-1** Start the exe on a copy of the old app's folder: "Deze gegevensmap moet eenmalig
      worden omgezet". "Omzetten" stays grey until the box is ticked. After converting: the
      report "Verslag van het omzetten" with the backup path
      (`%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\backups\`), every migration warning and
      every error/warning of the check (file and message, errors first), and the path of
      `<backup> verslag.txt` next to the zip (the same report plus the list of changes); "Maatwerk starten" opens the app with all students, exams, scores, opdrachten and
      RTTI texts as in the old app (spot-check a few grades and one rapport against the old app's
      PDF).
- [ ] **M-MIG-2** The backup zip opens in Explorer and holds the whole old `data\` folder.
- [ ] **M-MIG-3** `maatwerk-cli migrate <copy>\data --dry-run` lists what would change and changes
      nothing; `--apply --backup-dir <folder inside OneDrive>` is refused.
- [ ] **M-MIG-4** Admin tab "Gegevenscontrole" lists the check. Edit a group file by hand
      (Notepad): after "Opnieuw controleren" it shows "Buiten Maatwerk gewijzigd"; "Accepteren"
      removes the line. At the next admin login a notice says so before you look.
- [ ] **M-MIG-5** Put a copy of a group file next to it as `<naam> (1).json`: the check lists it as
      "OneDrive-conflictkopie".
- [ ] **M-MIG-6** (1.0, step 54b) Start the exe on a copy of a folder that 0.47 has not opened
      (an old backup, or a folder without `genormaliseerd` in `config.json`): "Maatwerk kan de
      gegevensmap niet openen" with "Deze gegevensmap is van een oudere Maatwerk-versie en wordt
      niet ondersteund. Open hem eerst met Maatwerk 0.47 om hem bij te werken."; nothing in the
      folder changed. `maatwerk-cli validate-data <copy>\data` reports the same text. A folder
      0.47 opened starts normally.

## macOS (M-MAC, step 16a)

On a Mac (macOS 12 or newer), with the CI artifact `maatwerk-macos-universal`, on a copy of
the data in OneDrive or a local folder:

- [ ] **M-MAC-1** Install as in `docs/install.md` "macOS": the `.dmg`, drag to Programma's, "Toch openen"
      once. The next start opens without a question. "Over Maatwerk" shows the version.
- [ ] **M-MAC-2** First start: "Kies de gegevensmap" (M-START-8); choose the copy. The app
      restarts on it; the next start goes straight there.
- [ ] **M-MAC-3** Score grid: arrows, Enter, Tab, typing, Cmd+C / Cmd+V a range (also from
      Numbers or Excel), Cmd+Z / Cmd+Shift+Z, fn+F1 toggles observatie 1. The sticky header
      rows stay while scrolling.
- [ ] **M-MAC-4** Charts (group overview, profile), the rapport preview (pdf.js: zoom with
      pinch, print button), the opdracht editor (CodeMirror: typing, autocomplete, Cmd+click on
      a name, the live preview, a click in the preview), dialogs (Escape, stacking; the header
      padding uses `:has()`, review 14 n5), the tab bar and the user menu (theme, accent) look
      and work as on Windows.
- [ ] **M-MAC-5** Fonts: the UI uses the system font (SF), the editor a monospace font; emoji
      in observaties show in colour; a printed rapport looks as on Windows (bundled fonts).
- [ ] **M-MAC-6** Two machines (one Windows, one Mac) on the same OneDrive folder: M-SYNC-1..2.
- [ ] **M-MAC-7** (review 19 m8) On the oldest Mac available (ideally macOS 12 with the Safari
      it shipped with, before any Safari update): note the macOS and Safari versions in "Over
      deze Mac" and Safari > Over Safari. Maatwerk either starts normally, or the splash says
      "Maatwerk kan niet starten: deze computer kan de rekenmodule (WebAssembly) niet laden"
      (the webview does not know the CSP's `'wasm-unsafe-eval'`). If the message appears, the
      minimum macOS/Safari in `docs/install.md` "macOS" is raised to the first version that starts.

## Linux (M-LNX, step 16b)

On a Linux PC (Ubuntu 24.04 or Mint 22), with the CI artifact `maatwerk-linux-x86_64`, on a
local copy of the shared folder synced as in `docs/install.md` "Linux: the shared folder":

- [ ] **M-LNX-1** `.deb`: `sudo apt install ./maatwerk-linux-amd64.deb`; Maatwerk is in the
      app menu with its icon and starts. "Over Maatwerk" shows the version.
- [ ] **M-LNX-2** AppImage (after `sudo apt install libfuse2t64`): starts; with a folder `data`
      beside the AppImage it opens that folder without asking, without one it asks "Kies de
      gegevensmap" (M-START-8).
- [ ] **M-LNX-3** The checks of M-MAC-3..5 with Ctrl instead of Cmd (score grid, charts, pdf.js,
      editor, dialogs (header padding: `:has()`, review 14 n5), tab bar, fonts and emoji; WebKitGTK).
- [ ] **M-LNX-4** Two users on the same Linux PC each start Maatwerk on their own copy and save
      a score (the lock folder is per user).
- [ ] **M-LNX-5** One Windows PC and the Linux PC on the same shared folder (OneDrive Client for
      Linux in `--monitor` mode): M-SYNC-1..2; a colleague's change arrives within the client's
      sync interval.
- [ ] **M-LNX-6** An opdracht made on Windows whose `.typ` names an image in other case
      (`Figuur.png` for `figuur.PNG`) compiles on Linux (quirk T32).

## AI assistant (M-AI, step 32)

With a real CLI installed and logged in (decision 61). Only synthetic opdrachten. The headless
version of M-AI-2/3 is `crates/maatwerk-core/tests/ai_real_cli.rs` (opt-in, see its docs).

- [ ] **M-AI-1** First opening of a rail button shows "Voordat je de AI-assistent gebruikt";
      Escape closes it without a chat, "Begrepen" opens the chat and it never shows again.
- [ ] **M-AI-2** Claude Code: "Antwoorden en punten aanvullen" on an opdracht; the status line
      shows the steps and the time; the diff card appears; Bekijken shows the hunks and the PDF
      preview; Toepassen changes the editor as one Ctrl+Z step; Ongedaan maken restores it.
- [ ] **M-AI-3** A second message in the same conversation resumes the session (the AI knows
      the first message); "Nieuw gesprek" starts over.
- [ ] **M-AI-4** Typing in `opdracht.typ` while the AI runs: the bar says the AI works on a
      copy; a hunk on the changed lines is a conflict and is skipped.
- [ ] **M-AI-5** Stop during a run: "Gestopt", nothing changes; a time limit of 1 minute in
      AI-instellingen gives the time-out card with the AI-instellingen button.
- [ ] **M-AI-6** Mistral Vibe: as M-AI-2 (stream fields and resume verified in step 40 with
      `ai_real_cli`); the transcript shows its read and edit steps; whether an attached image
      reaches the model (ADR-0009 _verify_ row).
- [ ] **M-AI-7** Not logged in (Claude Code: `claude auth logout`): the "Niet ingelogd" card
      appears at once, without a run (the login check before the first run, step 40).
- [ ] **M-AI-10** Toepassen with an image: the image appears in the opdracht only with the save
      (at once); Ongedaan maken before that drops it. A proposal on a placeholder image's name is
      unticked in Voorstel bekijken ("niet gezien"). Rail: letters CC, GPT, G, AG, V, CP; "bèta"
      on all but Claude Code and Vibe.
- [ ] **M-AI-8** AI-instellingen: change Claude Code's arguments ("aangepast"), Standaard
      herstellen; add an Eigen CLI that runs a script printing text: its answer shows, the
      check runs on Maatwerk's side; Opnieuw zoeken after installing a CLI adds it to the rail.
- [ ] **M-AI-9** Opdracht toevoegen with "Eerste versie laten maken met AI": the editor opens
      with the message sent; the opdracht keeps the empty template until Toepassen.
- [ ] **M-AI-10** Break an opdracht, generate opdrachten for a toets: the failed card names the
      opdracht and a student count (no names); "Laat AI dit oplossen" opens the editor with the
      text and the error attached, not sent.
- [ ] **M-AI-11** Beheer › Instellingen: switch the AI off for the school and save; a teacher
      (after reopening the editor) has no rail, no AI card in Opdracht toevoegen, no "Laat AI
      dit oplossen"; the user menu says "Uitgeschakeld door je school".
- [ ] **M-AI-12** macOS/Linux started from Finder or the desktop: the CLIs installed via npm or
      Homebrew are found (login-shell PATH) and run.

## Shutdown (M-END)

- [ ] **M-END-1** Closing the window ends the process (Task Manager) and marks the teacher offline
      for colleagues.
- [ ] **M-END-2** Render outputs go to
      `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\output\<pid>\` (one folder per run);
      folders of earlier runs disappear after a day. Printed copies in `rapporten\` stay.
