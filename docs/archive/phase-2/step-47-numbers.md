<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Step 47b: numbers golden before/after (fixture "Puntentoets")

The `tiny` fixture got one "alleen puntentotaal" exam (`nat-puntentoets-2025-2026`: P 40, B 4,
D 6, weging 1, weging SE 1, volgnummer 352), scored from its own PRNG (`prng(seed + 47)`), so no
other exam or score changed (checked: a regenerate before/after differs only in the new exam file
and its entries in the score records, `tiny` and `school`). The grades crate is unchanged.

**Cause of every change below:** the takers' year and SE averages now include this exam, and it is
their most recent counted test, so the trend compares its grade with the new average. Exam numbers
of every other exam and the verzameloverzicht are unchanged. Formats: `a1-a1` = r and SE afronden
1 (default), `k0-a2` = r afkappen 0, SE afronden 2.

## a1-a1: students

| student | Puntentoets | r gem.    | SE        | trend                   |
| ------- | ----------- | --------- | --------- | ----------------------- |
| 900001  | 3,3         | 5,4 → 5,0 | 6,0 → 5,5 | strongUp → strongDown   |
| 900002  | 2,1         | 4,2 → 3,7 | 5,3 → 4,5 | strongUp → strongDown   |
| 900003  | 3,1         | 5,0 → 4,6 | 5,5 → 4,9 | strongUp → strongDown   |
| 900004  | 5,4         | 8,3 → 7,7 | 7,6 → 7,0 | strongDown → strongDown |
| 900005  | 4,7         | 5,2 → 5,1 | 5,2 → 5,0 | level → level           |
| 900006  | 6,5         | 3,8 → 4,4 | 4,8 → 5,2 | strongUp → strongUp     |
| 900007  | 5,6         | 4,5 → 4,8 | 4,9 → 5,1 | strongUp → slightUp     |
| 900008  | 2,5         | 4,6 → 4,2 | 5,0 → 4,4 | strongUp → strongDown   |

Unchanged students: 0 of 8.

## a1-a1: groups

- 3-nat-cluster-2025-2026: changed
  - year: {"n":3,"mean":6.066666666666667,"sd":1.6213848676020415,"fails":67} → {"n":3,"mean":5.833333333333333,"sd":1.3224556283251583,"fails":67}
- 3a-nat-2025-2026: changed
  - year: {"n":8,"mean":5.125000000000001,"sd":1.2968712349342941,"fails":88} → {"n":8,"mean":4.9375,"sd":1.126873440098754,"fails":88}
  - yearHistogram: {"bins":[0,0,0,2,5,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,0,3,4,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}
- 5x-nat-2025-2026: changed
  - year: {"n":8,"mean":5.125000000000001,"sd":1.2968712349342941,"fails":88} → {"n":8,"mean":4.9375,"sd":1.126873440098754,"fails":88}
  - se: {"n":8,"mean":5.5375,"sd":0.8572302782799962,"fails":63} → {"n":8,"mean":5.2,"sd":0.758287544405155,"fails":75}
  - yearHistogram: {"bins":[0,0,0,2,5,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,0,3,4,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}
  - seHistogram: {"bins":[0,0,0,0,5,2,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,0,1,5,1,1,0,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}

Exams changed: nat-puntentoets-2025-2026. Summaries changed: false.

## k0-a2: students

| student | Puntentoets | r gem. | SE          | trend                   |
| ------- | ----------- | ------ | ----------- | ----------------------- |
| 900001  | 3,3         | 5 → 4  | 6,00 → 5,46 | strongUp → strongDown   |
| 900002  | 2,1         | 4 → 3  | 5,30 → 4,50 | strongUp → strongDown   |
| 900003  | 3,1         | 4 → 4  | 5,47 → 4,88 | strongUp → strongDown   |
| 900004  | 5,4         | 8 → 7  | 7,57 → 7,03 | strongDown → strongDown |
| 900005  | 4,7         | 5 → 5  | 5,15 → 5,00 | level → level           |
| 900006  | 6,5         | 3 → 4  | 4,80 → 5,23 | strongUp → strongUp     |
| 900007  | 5,6         | 4 → 4  | 4,93 → 5,10 | strongUp → slightUp     |
| 900008  | 2,5         | 4 → 4  | 5,00 → 4,38 | strongUp → strongDown   |

Unchanged students: 0 of 8.

## k0-a2: groups

- 3-nat-cluster-2025-2026: changed
  - year: {"n":3,"mean":5.666666666666667,"sd":1.699673171197595,"fails":67} → {"n":3,"mean":5,"sd":1.4142135623730951,"fails":67}
  - yearHistogram: {"bins":[0,0,0,1,1,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,0,2,0,0,1,0,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}
- 3a-nat-2025-2026: changed
  - year: {"n":8,"mean":4.625,"sd":1.4086784586980805,"fails":88} → {"n":8,"mean":4.375,"sd":1.1110243021644486,"fails":88}
  - yearHistogram: {"bins":[0,0,1,4,2,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,1,5,1,0,1,0,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}
- 5x-nat-2025-2026: changed
  - year: {"n":8,"mean":4.625,"sd":1.4086784586980805,"fails":88} → {"n":8,"mean":4.375,"sd":1.1110243021644486,"fails":88}
  - se: {"n":8,"mean":5.5275,"sd":0.848318189124812,"fails":75} → {"n":8,"mean":5.197500000000001,"sd":0.7691025614311788,"fails":88}
  - yearHistogram: {"bins":[0,0,1,4,2,0,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,1,5,1,0,1,0,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}
  - seHistogram: {"bins":[0,0,0,0,6,1,0,1,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5} → {"bins":[0,0,0,1,6,0,1,0,0,0],"upper":[1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5,9.5,10],"passBin":5}

Exams changed: nat-puntentoets-2025-2026. Summaries changed: false.
