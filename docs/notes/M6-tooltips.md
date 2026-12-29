<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# M6: the tooltips on Taxonomie and Cijferbepaling

For M6.3 c (M6 decision 58): one tooltip per option of the two selectors, on hover and on keyboard focus. In the app the example grades and
the graph come from `maatwerk-grades` (WASM), never from numbers typed in the UI; the second table is the expected result for a test.

| Option        | Text                                                                                                                                                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RTTI          | **R** Reproductie: geleerde stof weergeven. **T1** Training: een geoefende aanpak in een bekende situatie. **T2** Transfer: het geleerde gebruiken in een nieuwe situatie. **I** Inzicht: zelf een aanpak bedenken                                                                                                                                  |
| OBIT          | **O** Onthouden: weergeven, zonder het te hoeven begrijpen. **B** Begrijpen: in eigen woorden uitleggen, of een geoefende berekening. **I** Integreren: kennis verbinden in meerdere denkstappen. **T** Toepassen: gebruiken in een nieuwe, onvoorspelbare situatie. Below: O en B zijn oppervlakkig leren, I en T diep leren                       |
| Bloom         | **O** Onthouden: feiten en begrippen weergeven. **B** Begrijpen: uitleggen, samenvatten, vergelijken. **T** Toepassen: een methode uitvoeren. **A** Analyseren: ontleden en verbanden vinden. **E** Evalueren: beoordelen met criteria. **C** Creëren: iets nieuws ontwerpen. Below: Evalueren en Creëren passen vaker bij een PO dan bij een toets |
| Geen          | De vragen krijgen geen niveau. De analyse per vraag blijft, de analyse per niveau vervalt                                                                                                                                                                                                                                                           |
| N-term        | Bij 1,0 geeft de helft van de punten een 5,5. Hoger is soepeler, lager is strenger                                                                                                                                                                                                                                                                  |
| Cesuur        | Jij kiest welk percentage van de punten welk cijfer geeft. Daaronder en daarboven loopt het cijfer in een rechte lijn, naar 1 en naar 10                                                                                                                                                                                                            |
| Goed per punt | Zoveel punten zijn samen één cijferpunt, geteld vanaf 0. Het laagste cijfer is een 1,0. Het hoogste cijfer kan onder de 10 blijven                                                                                                                                                                                                                  |
| Fout per punt | Zoveel gemiste punten kosten één cijferpunt, geteld vanaf 10. Het laagste cijfer kan boven de 1 blijven                                                                                                                                                                                                                                             |

The examples, for a toets of 20 points:

| Setting           | 5 punten | 10 punten | 15 punten | 20 punten |
| ----------------- | -------- | --------- | --------- | --------- |
| N-term 0,5        | 2,8      | 5,0       | 7,3       | 10,0      |
| N-term 1,0        | 3,3      | 5,5       | 7,8       | 10,0      |
| N-term 1,5        | 3,8      | 6,0       | 8,3       | 10,0      |
| Cesuur 50% = 5,5  | 3,3      | 5,5       | 7,8       | 10,0      |
| Cesuur 60% = 5,5  | 2,9      | 4,8       | 7,2       | 10,0      |
| Cesuur 70% = 5,5  | 2,6      | 4,2       | 6,3       | 10,0      |
| Goed per punt 1,5 | 3,3      | 6,7       | 10,0      | 10,0      |
| Goed per punt 2   | 2,5      | 5,0       | 7,5       | 10,0      |
| Goed per punt 2,5 | 2,0      | 4,0       | 6,0       | 8,0       |
| Fout per punt 1,5 | 1,0      | 3,3       | 6,7       | 10,0      |
| Fout per punt 2   | 2,5      | 5,0       | 7,5       | 10,0      |
| Fout per punt 2,5 | 4,0      | 6,0       | 8,0       | 10,0      |
