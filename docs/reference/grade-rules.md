# Step 19: grade rules, analysis and decisions

Status: **decided by the user (2026-11-08), source of truth for step 19.** Sections 1-5 describe
the app before step 19; the "Decisions" section at the end says what it must do. Examples were
computed by running the app's real `ui/src/domain/grades.ts` (at `2542e41`).

Notation: `S` = points scored, `L` = maximum (normal questions), `n` = n-term.

## 1. What goes into the core

| Logic                                            | Where it lives now (copies)                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Grade of one attempt, RTTI of one attempt        | `domain/grades.ts` `calcGrade`, `calcResults`, `examResults`                                                        |
| Best attempt                                     | **5:** `domain/attempts.ts` `bestAttempt`, `resolveBestAttempts`; `groep-leerlingen.js`, `groepen.js`, `profiel.js` |
| Weighted year average                            | **3:** `profiel.js` `yearAvg`, `groep-leerlingen.js` `calcWeightedAvg`, `groepen.js`                                |
| SE average                                       | **2:** `profiel.js` `ptaAvg`, `groep-leerlingen.js`                                                                 |
| Mean, SD, % onvoldoende                          | **5:** `toetsen.js` (2x), `toets-overzicht.js`, `groepen.js`, `domain/scoregrid.ts`                                 |
| Rounding, pass/fail                              | `domain/format.ts`, `domain/grade-colors.ts` `isFail`, scattered `Math.round`/`toFixed`                             |
| Score grid totals and summary rows               | `domain/scoregrid.ts` (parses the displayed text back)                                                              |
| Histogram, grade groups, boxplot                 | `toets-overzicht.js`, `utils/grades.ts`, histogram again in `rapport.typ`                                           |
| RTTI statistics, question analysis               | `toets-overzicht.js` (3x), `profiel.js`                                                                             |
| Jaarlaag averages                                | `profiel.js`                                                                                                        |
| Rapport numbers (class average, advice brackets) | `domain/rapport.ts`; ranking in `rapport.typ`                                                                       |
| "The student's group"                            | **3 rules:** `store.js`, `domain/rapport.ts`, `toets-overzicht.js`                                                  |
| Trend arrow                                      | new                                                                                                                 |

**Stays in the UI:** decimal-comma formatting, colours, charts, score input parsing (B23: step 25),
"Cijfer onder" rules (B17, B18: step 30; they call the core's grade). **D4, D16, D17** are about
writing data, not numbers: checked separately in 19b.

## 2. One attempt

Since 1.6 a toets can have another cijferbepaling, taxonomie or number of marks: rules 39 to 46 at the end of section 6.

### Grade (`calcGrade`)

```
raw = 9 x S / L + n
n > 1: grade <= 1 + 2 x 9 x S / L     and  grade <= 10 - 0.5 x 9 x (L - S) / L
n < 1: grade >= 1 + 0.5 x 9 x S / L   and  grade >= 10 - 2 x 9 x (L - S) / L
then between 1 and 10; S >= L gives 10
```

My understanding: this is the CvTE rule. The code checks bounds in sequence instead of min/max
(quirk B29). **Tested: identical on 453,840 combinations** (n 0..3, L 1..120, half points). They
differ only for n above 4, which the UI does not allow.

| S / L | n   | raw   | grade (shown) | Why         |
| ----- | --- | ----- | ------------- | ----------- |
| 20/40 | 1   | 5,50  | 5,50 (5,5)    |             |
| 30/40 | 1   | 7,75  | 7,75 (7,8)    |             |
| 20/40 | 1,5 | 6,00  | 6,00 (6,0)    |             |
| 4/40  | 2   | 2,90  | 2,80 (2,8)    | upper bound |
| 38/40 | 3   | 11,55 | 9,775 (9,8)   | upper bound |
| 4/40  | 0,5 | 1,40  | 1,45 (1,5)    | lower bound |
| 38/40 | 0,5 | 9,05  | 9,10 (9,1)    | lower bound |
| 39/40 | 0   | 8,775 | 9,55 (9,6)    | lower bound |
| 0/40  | 3   | 3,00  | 1,00 (1,0)    | upper bound |

### Rounding: two findings

1. **The stored grade is not rounded; screens disagree on what they average.** The score grid
   averages the rounded grades, the cards and overview the unrounded ones (B6). Grades 6,46 6,46
   6,46 6,34: card **6,4**, grid **6,5**. Grades 5,44 5,44 5,54: unrounded mean 5,47 shows **5,5**,
   rounded mean 5,43 shows **5,4**, a pass/fail difference.
2. **A bug nobody listed: floating point rounds some exact halves down.** `(S / L) * 9` loses a
   tiny bit. 8,5/10 at n = 1 is exactly 8,65, but is computed as 8,649999... and **shows 8,6
   instead of 8,7**; 1,5/10 shows 2,3 instead of 2,4. At n = 1: 40 of 480 exact halves (L up to
   120). At the pass line only with n = 0 or 0,1: 54,5/90 at n = 0 is exactly 5,45, shows 5,4, a
   fail. Also `toFixed` versus `Math.round` (B8): mean 6,35 shows 6,3 on a card, 6,4 on a pill.

### Questions, N, empty, invalid

| Input (4 questions of 10 points, n = 1) | Points | Grade | R / T1 / T2 / I     |
| --------------------------------------- | ------ | ----- | ------------------- |
| 8, 6, 4, 2                              | 20/40  | 5,5   | 80 / 60 / 40 / 20   |
| 8, 6, empty, empty                      | 14/40  | 4,2   | 80 / 60 / NVT / NVT |
| 8, 6, N, N                              | 14/40  | 4,2   | 80 / 60 / 0 / 0     |
| N, N, N, N                              | 0/40   | 1,0   | 0 / 0 / 0 / 0       |
| all empty                               | 0/40   | none  | NVT                 |
| 12 (invalid), 6, 4, 2                   | 12/40  | 3,7   | 0 / 60 / 40 / 20    |
| only 12 (invalid)                       | 0/40   | none  | 0 / NVT / NVT / NVT |

The overview and vraaganalyse skip N (B1) and count over-max values (B2), unlike the above.

Bonus and diagnostic questions (normal 10 + 10, bonus 5, diag 5):

| Input          | Points | Grade | Note                     |
| -------------- | ------ | ----- | ------------------------ |
| 7, 7           | 14/20  | 7,3   |                          |
| 7, 7, bonus 3  | 17/20  | 8,7   | bonus in S, not in L     |
| 10, 6, bonus 5 | 21/20  | 10,0  | S >= L gives 10          |
| only bonus 3   | 3/20   | 2,4   | a grade from bonus alone |
| only diag 3    | 0/20   | none  | diag never counts        |
| 7, 7, diag 5   | 14/20  | 7,3   |                          |

### Override

`cijfer` replaces the grade in every statistic; points and RTTI still come from the scores;
"stale" warning when the calculated grade moved since. Calculated 4,6, override 6,0: grade 6,0.

## 3. Attempts and averages

- **Best attempt:** highest grade over original and resits (override included); the earliest wins
  a tie; attempts without a grade are skipped. Original 4,8, herkansing 6,2: 6,2 counts. Herkansing
  3,5: 4,8 counts.
  A resit of a resit counts for the original (decision 31).
- **Year average:** `sum(weging x best grade) / sum(weging)` over the year's tests with a grade;
  missing tests are not 0; `weging` of the original, default 1; PTA tests included; weging 0 falls
  out. Grades 6,0 (w1), 8,0 (w2), diagnostic 3,0 (w0): **7,3**.
- **SE average:** same, PTA only, over **all years**, weight `weging_se`, else `weging`, else 1.
  6,0 (w1), 7,0 (w3): **6,8** (6,75).
- **Class statistics:** mean; SD with `/ n` (population); % onvoldoende = students below 5,5.
  [5, 6, 7, 8]: mean 6,5, SD 1,1 (with `/ (n-1)` it would be 1,3). One student: grid empty, elsewhere 0,0.
- **Group card:** mean, SD and % onvoldoende of the students' year averages.
- **Jaarlaag average (profile):** mean of the year averages of students in that jaarlaag. The SE
  version uses the _currently selected_ year's students (B16).

### Shown averages (Cijfergemiddelden, step 38, decisions 91-93)

A student's r (year average) and SE average are shown under the school's format, separately per
average: **afronden** (half-up) or **afkappen** (towards zero), to **0, 1 or 2** decimals.
Default afronden 1 (as before). Floating-point noise is removed first (billionths, as `round_to`),
so a value that is exactly a half or exactly on a decimal stays there. Exam numbers are not
affected (always afronden 1).

| Average                   | Afronden 0 | Afronden 1 | Afronden 2 | Afkappen 0 | Afkappen 1 | Afkappen 2 |
| ------------------------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- |
| 5,45                      | 5          | 5,5        | 5,45       | 5          | 5,4        | 5,45       |
| 5,9                       | 6          | 5,9        | 5,90       | 5          | 5,9        | 5,90       |
| 5,3 and 5,7 (w1) = 5,5    | 6          | 5,5        | 5,50       | 5          | 5,5        | 5,50       |
| 6,0 (w1), 7,0 (w3) = 6,75 | 7          | 6,8        | 6,75       | 6          | 6,7        | 6,75       |
| 5,4, 5,5, 5,6 (w1) = 5,5  | 6          | 5,5        | 5,50       | 5          | 5,5        | 5,50       |
| 7,0 (w2), 8,0 (w1) = 7,33 | 7          | 7,3        | 7,33       | 7          | 7,3        | 7,33       |
| 6,95                      | 7          | 7,0        | 6,95       | 6          | 6,9        | 6,95       |

- **Pass/fail** (red, % onvoldoende) uses the shown value: afkappen 0 turns 5,9 into 5, a fail.
- **Group numbers** (group card mean/SD/% onv., group overview footer, jaarlaag average, profile
  peers) are computed from the shown student values and shown at afronden 1 (decision 21).
- **Group card distribution** (step 46, user 2026-12-03, `histogram_of_averages`): the bars 1-10
  of the exam card (each from 0,5 below to 0,5 above, 10 includes 10,0), a student placed by the
  _shown_ value in hundredths, so the bars agree with % onvoldoende. Afkappen 2, raw 5,478 /
  5,5 / 6,449 / 7,96 -> shown 5,47 / 5,50 / 6,44 / 7,96 -> bars 5: 1, 6: 2, 8: 1 (rounding to
  tenths first, as the exam histogram does, would put 5,47 in bar 6). At 0 or 1 decimals the
  same as the exam histogram of the shown values.
- **Test set:** `crates/maatwerk-grades/tests/data/shown_averages.json`, generated by
  `tools/fixtures/shown-averages.mjs` (fixed seed, exact integer arithmetic): every row of this
  table and more named edge cases, all grade pairs, 3000 random weighted averages (2-8 grades,
  weights 0-5 including tenths) and 200 groups, for all six formats. `trap` marks the cases a
  naive double implementation gets wrong (688 cases, among them 3,4999... afronden 0 -> 3 instead
  of 4, and 5,999... afkappen 0 -> 5 instead of 6).

## 4. Charts and rapport

- **Histogram:** bins on the unrounded grade: 5,47 passes yet falls in `<5,5` (B7).
- **Grade groups:** `<4, 4-5, 5-6, 6-7, 7-8, >8`; the label `>8` includes 8,0.
- **Boxplot:** no interpolation. [5, 6, 7, 8]: Q1 6, median 7, Q3 8; Excel gives 5,75 / 6,5 / 7,25.
- **Rapport class average per question:** rounded first, percentage from the rounded value (B12).
- **Rapport advice:** % below 40 = laag, below 70 = midden, else hoog (per file). No I row (B11).
- **Rapport exclusions:** a student with only N or only an override gets no rapport (B10).
- **Ranking (T9):** the text says "beste 33%" but is about the top 10%; "beste 67%" is about the
  next 10%. 25 grades: 2 and 3 students. 30 grades: 3 and 3. Shown from 10 grades (the comment says 3).
- **Results per onderwerp:** decision 36.
- **Trend (decision 12, spec 2.4):** best attempt of the most recent counted test (decision 34) minus the
  weighted year average as shown (decision 33); `|d| < 0,5` level, `0,5..1,0` slight, above 1,0
  strong.

## 5. Architecture

Today every grade is computed synchronously in the UI (29 call sites, the grid on every keystroke),
and the e2e tests run on a mock backend without Rust. The plan says Tauri commands.

## 6. Decisions

Filled in as the user answers (2026-11-08).

1. **Formula:** correct; the core writes it in the CvTE min/max form (no number changes for n 0-3).
2. **Which grade:** the grade rounded to 1 decimal everywhere (mean, SD, year and SE average, best
   attempt, histogram, % onvoldoende).
3. **Rounding:** exact half-up everywhere; floating-point noise removed first, also in point totals.
4. **N and empty:** N = 0 points of the max everywhere (grade, RTTI, overview, vraaganalyse,
   rapport); all N stays 1,0 and gets a rapport (B10). Empty = 0 for the grade, left out of RTTI.
5. **Invalid, bonus, diag:** the grade rules as listed, applied everywhere. RTTI over normal
   questions only; invalid = 0 of max; only invalid = no grade. Bonus in S, not in L; bonus alone
   gives a grade. Diag never counts. Vraaganalyse shows every question separately.
6. **Override:** rules unchanged; an override-only student now also gets a rapport (grade and "met
   de hand overschreven", no question table).
7. **RTTI averages:** pooled points (sum of points / sum of max) everywhere; Gem. and SE use the
   best attempt per test; the bars keep showing every attempt.
8. **Best attempt:** highest grade for inhaal and herkansing alike, the earliest on a tie.
9. **Year average:** formula as in section 3; tests without a grade are skipped; a resit without
   an original counts with its own weging.
10. **SE average:** formula as in section 3, over all years; the weight always comes from the
    original test. (Correction: the code took it from the counting attempt.) The cards and the SE column of a class show it in klas 4 to
    6, on the vmbo from klas 3 (M5 decisions 173 and 176; vmbo and havo together count as havo); the SE column also stands there in a year with an SE-toets.
11. **Mean and SD:** divide by n; one student gives SD 0,0 on every screen, including the grid.
12. **Populations:** as in section 3. Grid average Totaal uses real half points and the max of the
    normal questions (B4); jaarlaag SE peers come from the student's own last year (B16).
13. **Trend** (the choice of the most recent test is replaced by decision 34): most recent =
    highest volgnummer in the selected year among the student's tests
    with a grade and weging above 0; d = the two rounded numbers on screen; levels from spec 2.4
    (+0,4 level, +0,5 and +1,0 slight, +1,1 strong). One test: level. No grade: no arrow. Until
    55b the average in `d` was always at one decimal; decision 33 takes the shown one.
14. **Charts:** rounded grades; half-open bins; boxplot as Excel QUARTILE.INC; last grade-group
    label becomes `≥8`.
15. **Rapport numbers:** class % from the unrounded average (B12); advice level from the rounded %
    the student reads; an I row when the test has I questions (B11).
16. **Ranking (T9):** the same students, text "beste 10%" and "beste 20%"; comment corrected to 10.
17. **Group of a student (B19, B31):** among groups with the exam's vak, jaarlaag and an overlapping
    schoolsoort, the first by name; if none, the first of all groups by name. The rapport looks among the
    groups of the exam first (M3 decision 110). **Summary (B14):**
    every attempt is read with its own questions.
18. **Unknown RTTI tag (B28):** the question counts in the grade, in no RTTI category; a warning in
    Gegevenscontrole; the data is not rewritten.
19. **PO:** as in decisions 16, 17 and 22 of `docs/archive/phase-2/PLAN-2.md`; grade rounded once, at the end; no RTTI;
    counted with weging and weging SE; best attempt counts. The grade function comes in step 21a.
20. **Architecture:** a pure Rust crate, native for core, CLI and rapport, WebAssembly for the UI
    and the mock (`docs/adr/0011-grades-in-webassembly.md`).

21. **Averages of averages (group card, jaarlaag average):** of the students' year averages as
    shown, rounded to 1 decimal; SD and % onvoldoende too.
22. **A bad weging in a file:** negative counts like 0 (the test falls out); not a number counts as
    1; Gegevenscontrole lists it; the data is not rewritten.
23. **An unknown question `kind` in a file:** counts as a normal question; Gegevenscontrole lists
    it; the data is not rewritten.
24. **Empty on the rapport (found in review, M3):** the advice table and RTTI bars count an empty
    question as 0 of its max, as the grade on that page does: `8, empty, empty` of 10 each is
    `8 / 30 (27%)`, laag; an all-empty category is `0 / 30 (0%)`, laag. Grid and overview keep
    leaving empty out (decision 4); the class average still skips it (decision 15).
25. **The year's tests (found in review, M4):** every screen and the CLI use all tests of that vak
    and school year that the student has a grade for, so one student has one year average. The
    group overview's columns still show only the group's jaarlaag. Of a sectie with several vakken,
    a student card stands under a group and takes the tests of that group's vak only, as the group
    card does (M3 decision 46): wiskunde B 7,5 and wiskunde D 6,2 are two cards, not one 6,9.
    A verzamelkaart over a combination (wiskunde A and C) takes each student once, with the average
    in the vak of their own class (M3 decision 53).
26. **Average points (found in review, m5):** the grid's average Totaal counts only rows with a
    grade, as the exam card does.
27. **A diagnostic test in the RTTI Gem. (user, 2026-11-09, review 20 m4):** a student's year Gem. in
    the profile leaves out tests with `diagnostic: true`; the bars still show them. A test with
    weging 0 that is not diagnostic stays in. Example, T1 points of a normal test 8/10 and a
    diagnostic test 10/40: before 18/50 = **36%**, after 8/10 = **80%**. No change on the fixtures
    (they have no diagnostic test) or on existing data: D could not be set before 0.11.
28. **PO bonus/malus lines (user, 2026-11-11, step 23; PLAN-2 decision 17):** rubric grade R =
    round1(10 × punten ÷ max, between 1,0 and 10,0) as before; student grade = R + the group's
    lines + the student's own lines, held between 1,0 and 10,0 **once, at the end** (R 9,8, group
    +0,5, own −0,5 gives 9,8, not 9,5). The "projectgroep" grade in the grading footer is R +
    group lines, held 1,0..10,0 (display only). A line is in grade points with at most one
    decimal, from −9,0 to +9,0, not 0. A PO is gradeable as a test: one scored category is enough,
    an unscored one counts 0; lines alone give no grade. An override still replaces the result.
29. **The score grid's GEMIDDELDE row (user, 2026-11-12, step 25, board 13):** besides Totaal
    and Cijfer (unchanged), the row shows per question the class average of the toets rapport
    (`class_questions`: N and an invalid score count 0, empty is left out, one decimal; empty when nobody has an
    entry), per observatie how many students have it ticked, and per R/T1/T2/I the mean of the
    students' percentages over the rows with a grade, NVT left out, whole percent (NVT when no
    such row has one). Display only: no stored number changes. The STANDAARDDEVIATIE row is
    unchanged (Totaal and Cijfer). Example on the tiny fixture, Toets H1, 3a nat (8 students):
    questions 1,2 / 0,9 / 2,1 / 0,7 / 1,3 / 0,6 / 0,9; observaties 4 / 1 / 2 (in `obs_ids` order;
    the grid shows the columns by name); Totaal 7,1 / 16 and Cijfer 5,4 as before; R 40%, T1 48%,
    T2 52%, I 23%. (Step 53.10: the text said Cijfer 5,0, which leaves out one student's override
    8,8; the grid has always shown 5,4. e2e `score-grid.spec.ts` "decision 29".)
30. **No SE weight from another school year (user, 2026-12-14, PLAN-2 decision 223; review 1.0
    m39):** the original that gives the weight (decision 10) is a test of the same school year. A
    resit whose original is missing there uses its own weging SE, also when its parent id exists in
    another year: that is another test. Orphan resit 8,0 (own weging SE 1), the parent id only in
    another year with weging SE 3, next to 6,0 (w1): before (6,0 + 3 × 8,0) / 4 = 7,5, now **7,0**.
31. **Resits of resits (user, 2026-12-14, PLAN-2 decision 223; review 1.0 m37):** a resit of a
    resit belongs to the original at the start of the chain: one family, best attempt, the
    original's weging. A 6,0 (w1), B resit of A 5,0, C resit of B 7,0, D 8,0 (w1): year average
    before (6,0 + 8,0) / 2 = 7,0 (C left out), now (7,0 + 8,0) / 2 = **7,5**, and the SE the same.
    A test that names itself as its parent is an original. The original is gone: the chain is one
    orphan family with the weging of its oldest test. Tests that are each other's resit (a loop)
    have no original: **not decided**, so they count as before (not in the year average; in the SE
    each on its own, with its direct parent's weging). The app writes none of these;
    Gegevenscontrole reports them. One helper (`attempts::origin`) for the families, the year and
    SE average, the trend and the student's history.
32. **A diagnostic test with a weging (user, 2026-12-14, PLAN-2 decision 222; review 1.0 m36):** a
    test with `diagnostic: true` weighs 0 in the year and SE average and is never the trend's last
    test, whatever weging its file has (the app writes 0). 6,0 (w1) and a diagnostic 3,0 (w1):
    before 4,5, now **6,0**. As the weging, the flag is the original's, also for its resits. A
    grade by hand outside 1,0-10,0 still counts as stored (65 next to 6,0: 35,5);
    Gegevenscontrole warns.
33. **Trend against the shown average (user, 2026-12-14, PLAN-2 decision 221; review 1.0 M16):**
    `d` = the last grade (one decimal) minus the year average as the card shows it, under the
    school's Cijfergemiddelden format; not rounded again, so under two decimals `d` is in
    hundredths (last 7,8, average 7,35: 0,45, level). Under afronden 1 nothing changes.

    | Last grade | Raw average | Format     | Shown | `d` before      | `d` now      |
    | ---------- | ----------- | ---------- | ----- | --------------- | ------------ |
    | 5,6        | 4,8         | afkappen 0 | 4     | 0,8 slightUp    | 1,6 strongUp |
    | 7,8        | 7,45        | afronden 0 | 7     | 0,3 level       | 0,8 slightUp |
    | 5,0        | 5,49        | afronden 0 | 5     | −0,5 slightDown | 0,0 level    |
    | 8,0        | 7,25        | afronden 1 | 7,3   | 0,7 slightUp    | 0,7 slightUp |

34. **The trend's most recent test goes by periode (user, 2026-12-23, M3 decision 94):** the test with
    the highest toetsnummer (volgnummer) in the last periode in which the student has a grade. A
    teacher may add a test of an earlier periode later; it then has a higher number, but is not the
    last. Which tests count is unchanged (decisions 13, 31, 32: a grade, weging above 0, not
    diagnostic), and so is the calculation (decision 33). A family has the periode of its original,
    as it has its volgnummer: a herkansing in a later periode does not move the test. A test without
    a periode keeps its place by volgnummer: it is the last only when its number is higher than that
    of the test found by the rule. New toetsnummers (M3 decision 90) can change the last test only
    within one periode, or next to a test without a periode; the first is accepted (user, 2026-12-23).

    | Tests of the student (periode, toetsnummer: grade)  | Last before | Last now |
    | --------------------------------------------------- | ----------- | -------- |
    | 1, 301: 6,0; 2, 302: 8,0; 1, 303 (added later): 4,0 | 4,0         | 8,0      |
    | 1, 303: 6,0; 2, 301: 8,0; 3, 302: no grade          | 6,0         | 8,0      |
    | 1, 304: 5,0; 2, 303: 8,0; 2, 302: 7,0               | 5,0         | 8,0      |
    | 1, 303: 6,0; 2, 302: 8,0; none, 304: 4,0            | 4,0         | 4,0      |

35. **The numbers of an exam count the students of its groups (M3 decisions 47, 78):** the grades,
    average, SD, histogram and observaties of a test or PO (its card, its verzamelkaart, the exam and
    PO overviews, the test's mean and SD in the student profile) count the students of the groups in its `groepen`; without `groepen` those of every
    group that matches its schoolsoort, jaarlaag and vak. A PO also counts every student in one of its
    projectgroepen. When no student is in one of these groups (all were removed), every student with a
    score counts, as before. A student who left the groups of an exam keeps the score: it counts in
    their own averages, trend and SE, not in the exam's numbers. The crate's calculations are
    unchanged; only the list of grades is shorter (`vakken::items::exam_takers`).
    The class results in the rapport (class result per question, top 10/20, histogram) count the same
    students (M3 decision 102), also one whose own jaarlaag is not the exam's (one vak in a higher
    year): that student has a rapport for the exam too (M3 decision 108). A student of the jaarlaag
    outside the groups keeps their rapport and gets no top 10/20 line. When nobody in the groups has a
    score for a question, its class result is "—" (since M5 decision 170 per question; before, only when nobody had any score). Before/after: `docs/archive/M3/notes/M3.5-rapport-numbers.md` and
    `docs/archive/M3/notes/M3.6-numbers.md`.
36. **Results per onderwerp (M5 decisions 51, 52, 54, 143, 144):** points of the maximum per onderwerp, by the RTTI rules: normal questions
    only, `N` and an invalid score are 0 of the maximum, empty is left out, bonus and diagnostic questions are in nothing. Grades do
    not change. A question with several onderwerpen counts as the sectie chose (`onderwerpTelling`): with **Verdeelde punten** (the
    default) each gets an equal part of its points and maximum, divided within a vak; with **Volle punten** each gets all of them. In a
    total (subdomein, domein) a question counts once: the sum of its parts, or all its points. A group is pooled points. The percentage
    is whole, a half goes up, and is made from unrounded sums (thirds). "2 vragen" counts the normal questions, also without a score.
    The caller says per student which links count: those of the student's own lists and vak, a pair of both lists once, also when it is in the
    archive (M5 decision 155), an archived onderwerp and another one with its name in the same list once (M5 decision 158; two that are both
    offered stay two; of several in the archive, none offered, all are one), a whole
    subdomein as a line of its own, an unknown one in no total. All examples: `tests/golden/logic/onderwerpen.json`.

    | Question 1 (4 points: Kettingregel, Raaklijnen) scored 2; question 2 (2: Kettingregel) scored 2 | Verdeeld    | Vol         |
    | ----------------------------------------------------------------------------------------------- | ----------- | ----------- |
    | Kettingregel                                                                                    | 3 / 4 = 75% | 4 / 6 = 67% |
    | Raaklijnen                                                                                      | 1 / 2 = 50% | 2 / 4 = 50% |

37. **Results per onderwerp over several toetsen (M5 decisions 54, 158):** the tab Onderwerpen of the leerlingprofiel. Of each toets the best
    poging counts (rule 17), with its own questions and onderwerpen, and no diagnostic toetsen (rule 27). Their points are added up by rule 36
    (`pooled_topics`); it is not the average of the percentages. "3 vragen" are the normal questions with the onderwerp, also without a
    score, of the toetsen in which the student has a result for it. A toets whose best poging has no onderwerpen adds nothing.
    The buttons choose the toetsen (M5 decision 166): the school year; Onderbouw (jaarlaag 1 to 3, on the vmbo 1 and 2) or Bovenbouw
    (from 4, on the vmbo from 3) of all years, by the jaarlaag of the toets and the schoolsoort of the student in that year (M5 decision 173); SE, every SE-toets of all years, which counts in its bouw too. A poging belongs with its original: a herkansing of an
    SE-toets is SE, as in the SE average.
    Examples: `tests/golden/logic/onderwerpen-profiel.json`.

    | Kettingregel              | Verdeeld      | Vol           |
    | ------------------------- | ------------- | ------------- |
    | Toets 1 (3 of 4, 4 of 6)  | 75%           | 67%           |
    | Toets 2 (3 of 6)          | 50%           | 50%           |
    | Together                  | 6 / 10 = 60%  | 7 / 12 = 58%  |
    | With last year's (4 of 4) | 10 / 14 = 71% | 11 / 16 = 69% |

38. **The block Onderwerpen of the rapport (M5 decisions 68, 158, 159, 161):** `rapport_topics`, by rule 36 with two differences. An empty
    question is 0 of its maximum, as in the other numbers of the rapport (rule 24). Gemiddeld per onderwerp is the averages of its questions in the
    Scoretabel (`class_question`, unrounded: empty is left out) added up, each for its part, so on the student's own maximum; "—" when one of the
    questions has no result of the class. The two percentages are whole and made from unrounded points; the points, for the graph, have one decimal.
    Examples: `tests/golden/logic/onderwerpen-rapport.json`.

    | Question 1 (4: Kettingregel, Raaklijnen): Anna 4, Bram 2; question 2 (2: Kettingregel): Anna 2, Bram empty | Verdeeld      | Vol           |
    | ---------------------------------------------------------------------------------------------------------- | ------------- | ------------- |
    | Kettingregel, Bram                                                                                         | 1 / 4 = 25%   | 2 / 6 = 33%   |
    | Kettingregel, Gem.                                                                                         | 3,5 / 4 = 88% | 5,0 / 6 = 83% |
    | Raaklijnen, Gem.                                                                                           | 1,5 / 2 = 75% | 3,0 / 4 = 75% |

### Cijferbepaling, taxonomie and two marks (M6)

Approved by the user on 2026-12-31 (M6 decisions 47 to 53, 56, 59, 62, 71 to 84 and 91). The questions and alternatives, with more examples:
`M6.2-rules.md`. A toets with RTTI, the N-term and one mark has the numbers of before; no toets can get anything else on a screen before M6.4. A PO
and a mix within the vmbo have one mark.

**Provisional, until the user's OK at stop 2** (`M6.2-numbers.md`, part 3): the SE average stays one number, in which a toets with two marks counts with
the lower mark that the student has by the classes of that school year; and the six other choices in that table.

39. **Cijferbepaling (`calc_grade`, `norm.rs`).** `S`: the points scored with bonus; `L`: the maximum of the normal questions. The cijfer is between 1
    and 10 and is rounded once, to one decimal, a half up.
    - **N-term:** section 2, unchanged.
    - **Cesuur**, percentage `p` gives cijfer `g`, `C = p × L`, not rounded: `S ≤ C`: `1 + (g − 1) × S / C`; above it `g + (10 − g) × (S − C) / (L − C)`.
    - **Goed per punt** `x`: `S / x`. **Fout per punt** `x`: `10 − (L − S) / x`.

    `L` = 40, Cesuur 60% = 5,5 (24 punten), `x` = 4:

    | Punten | N = 1 | Cesuur | Goed per punt | Fout per punt |
    | ------ | ----- | ------ | ------------- | ------------- |
    | 12     | 3,7   | 3,3    | 3,0           | 3,0           |
    | 20     | 5,5   | 4,8    | 5,0           | 5,0           |
    | 24     | 6,4   | 5,5    | 6,0           | 6,0           |
    | 30     | 7,8   | 7,2    | 7,5           | 7,5           |
    | 36     | 9,1   | 8,9    | 9,0           | 9,0           |

40. **The edges of a cijferbepaling (M6 decisions 59, 71 to 73, 75).**
    - Bonus above full marks: the formula goes on, up to 10. 22 of 20 punten with Goed per punt 2,5: 8,8 (full marks: 8,0).
    - No normal points: no cijfer, with every cijferbepaling. Everything empty or invalid: no cijfer. Everything `N`: `S` is 0, so 1,0, but with
      Fout per punt 2,5 of 20 punten 2,0.
    - A damaged norm in a file: no cijfer, an overwritten one still counts; of two marks only the damaged one is gone. A value outside the
      limits of the fields that can be calculated with, counts.
41. **"Voldoende vanaf", the lowest and the highest cijfer (`norm_info`; M6 decisions 56, 74).** The lowest score in half points with a rounded cijfer
    of at least 5,5; without bonus, so `None` ("Geen voldoende mogelijk") when full marks are not enough. The lowest and highest cijfer are those of
    0 punten and of full marks. `norm_graph` gives the points of the line, not rounded.

    | Toets                       | Voldoende vanaf | Laagste | Hoogste |
    | --------------------------- | --------------- | ------- | ------- |
    | 37 punten, Cesuur 60% = 5,5 | 22              | 1,0     | 10,0    |
    | 20 punten, Goed per punt 4  | none            | 1,0     | 5,0     |
    | 20 punten, Fout per punt 5  | 0               | 6,0     | 10,0    |

42. **The levels of a taxonomie (`niveaus.rs`; M6 decision 53).** RTTI has R, T1, T2, I; OBIT O, B, I, T; Bloom O, B, T, A, E, C; Geen none. The rules of
    RTTI hold for the levels of OBIT and Bloom: `N` and an invalid score are 0 of the maximum, empty is left out, bonus and diagnostic questions are in
    nothing, a level without punten is "NVT", the percentage is whole. A question with an unknown level counts in the cijfer and in no level.
    Results over several toetsen are added up per taxonomie, never together: the I of OBIT (Integreren) is not the I of RTTI (Inzicht).

    | Toets | Taxonomie | Question of 10 punten | Scored | Levels                          |
    | ----- | --------- | --------------------- | ------ | ------------------------------- |
    | 1     | OBIT      | I                     | 9      | OBIT: I 90%; O, B and T "NVT"   |
    | 2     | RTTI      | I                     | 4      | RTTI: I 40%; R, T1 and T2 "NVT" |
    | both  |           |                       |        | OBIT: I 90% and RTTI: I 40%     |

43. **Two marks (`Results.cijfers`; M6 decisions 50, 79).** A toets for two levels next to each other can have a norm per level: the same punten, two
    cijfers. Of an overwritten cijfer:
    - The one of a level replaces only that mark, with its own sign "gewijzigd".
    - One that was given when the toets had one mark counts for both, until the teacher overwrites one of the two.
    - Back to one mark: the calculated cijfer returns; those per level stay in the file and do not count.

    A toets of 40 punten, Cesuur 50% = 5,5 for havo and 60% = 5,5 for vwo ("toets K"):

    | Punten | Havo | Vwo |
    | ------ | ---- | --- |
    | 20     | 5,5  | 4,8 |
    | 24     | 6,4  | 5,5 |
    | 26     | 6,9  | 6,1 |
    | 30     | 7,8  | 7,2 |

44. **Which marks a student has (`groups.rs`; M6 decisions 80 to 82).** The levels of the classes of the vak in that school year: now, not those of when the
    toets was made. Two classes: the levels of both, of three levels the two highest. No class: the schoolsoort of the student; empty: both marks. Per
    level a student gets the nearest mark of the toets (order vmbo, havo, vwo). A student of vmbo/havo who made toets K has the havo cijfer for both.
45. **Averages, best poging and trend per mark (`_at`; M6 decisions 51, 76, 77).** A student of two levels has two averages: one mark counts in both, of
    two marks each in its own. Weging and Cijfergemiddelden are the same for both. The best poging and the trend are per mark too; a herkansing with
    another number of marks than its original is allowed.

    | Toets (toets K weging 2) | Havo           | Vwo                        |
    | ------------------------ | -------------- | -------------------------- |
    | N = 1, 24 of 40          | 6,4            | 6,4                        |
    | K, 26 punten             | 6,9            | 6,1                        |
    | as K, 20 punten          | 7,0 (by hand)  | 4,8                        |
    | **Average**              | 27,2 / 4 = 6,8 | 23,4 / 4 = 5,85, shown 5,9 |

    The levels of the taxonomie, the onderwerpen and the observaties come from one poging: the one that counts for the highest level of the student
    (M6 decision 78). K, 22 punten: 6,0 and 5,1; herkansing with 60% and 65%, 24 punten: 5,5 and 5,2. The original counts for havo, the herkansing for
    vwo, and the herkansing gives the levels.

46. **Numbers of a toets, a class and a jaarlaag with two marks (M6 decisions 83, 84).** Average, SD, onvoldoende, histogram, cijfergroepen and
    ranking are per mark, over the students who get that mark; what is about punten is not. A mixed class has its kaart numbers twice, over the averages
    of each level. In a comparison with the jaarlaag everyone counts; a student with two averages counts with the one of the level that is looked at.

    | Toets K                                                          | Havo | Vwo |
    | ---------------------------------------------------------------- | ---- | --- |
    | Class havo/vwo (20, 26, 30 punten) and vwo class (24, 32): count | 3    | 5   |
    | Average                                                          | 6,7  | 6,3 |
    | SD                                                               | 0,9  | 1,1 |
    | Onvoldoende                                                      | 0%   | 20% |
