# Maatwerk

**Toetsresultaten, analyse met RTTI, OBIT of Bloom en opdrachten op maat, voor docenten en
secties in het voortgezet onderwijs.**

Een spreadsheet weet niet wat een toets is. Elke sectie bouwt haar eigen Excel-bestand, met
formules die één collega begrijpt, tabbladen die uit de pas lopen en cijfers die net anders
worden afgerond dan afgesproken. Maatwerk kent toetsen, herkansingen, PO's, weging en niveaus
(RTTI, OBIT of Bloom): je voert punten in, en de cijfers, analyses en rapporten volgen vanzelf,
voor de hele sectie op dezelfde manier. En Maatwerk stopt niet bij het cijfer. Per **onderwerp**
zie je wat een klas en een leerling al beheersen. En hoe een leerling werkt (een rekenfout, een vergeten
eenheid, een vraag die niet goed gelezen is), leg je bij het nakijken vast als **observatie**.
Daarna krijgt elke leerling met één klik een **opdracht** die daarbij past, als nette PDF, op
naam, zo uit te delen bij de toetsbespreking. Zo wordt nakijken het begin van de volgende les.

**[Probeer de demo →](https://open-beta-onderwijs.github.io/Maatwerk/demo/)** Een fictieve
school in je browser: geen installatie, en niets wordt opgeslagen.

## Zo ziet het eruit

**Toetsen.** Alle toetsen van het schooljaar bij elkaar, met het gemiddelde, de verdeling van de
cijfers en de observaties die het vaakst voorkwamen. Een inhaaltoets of herkansing hoort bij het
origineel: klap de verzamelkaart open en je ziet ze naast elkaar.

![Het tabblad Toetsen, met een opengeklapte verzamelkaart](docs/images/readme/toetsen.png)

**Scores invoeren.** Punten per vraag in een raster dat werkt als een spreadsheet: met het
toetsenbord, of geplakt uit Excel. Het cijfer staat er meteen achter. Observaties zet je erbij met
F1, F2, … Een cijfer dat je zelf aanpast, blijft herkenbaar, met het berekende cijfer erbij.

![Scores invoeren in het raster van een toets](docs/images/readme/scores-invoeren.png)

**Cijfers per groep.** De boxplots zetten de groepen naast elkaar: de spreiding, de mediaan en
elke leerling als stip, met de grens van 5,5.

![Boxplots van de cijfers per groep](docs/images/readme/boxplot-cijfers.png)

**Vraaganalyse.** Per vraag het percentage van de punten, gekleurd naar niveau, voor
alle leerlingen en per groep. Je ziet meteen welke vragen tegenvielen.

![Vraaganalyse van een toets](docs/images/readme/vraaganalyse.png)

**Onderwerpen.** Koppel de vragen van een toets aan de onderwerpen van je sectie, en je ziet per
onderwerp hoeveel van de punten de klas en elke leerling haalden. In het leerlingprofiel tellen
de onderwerpen op over meer toetsen.

![Resultaten per onderwerp van een toets](docs/images/readme/onderwerpen.png)

**Analyse per niveau.** Per toets en per groep: hoe scoort de klas op reproductie, training,
transfer en inzicht. Werkt je sectie met OBIT of Bloom, dan zie je de niveaus daarvan.

![RTTI-analyse van een toets](docs/images/readme/rtti-analyse.png)

**Leerlingrapport.** Per leerling de punten per vraag en per onderwerp naast het gemiddelde van de
groep, de observaties en een leeradvies per niveau, als PDF om mee te geven of te
bespreken.

![Een leerlingrapport als PDF](docs/images/readme/leerlingrapport.png)

**Observaties.** Een observatie gaat over hoe een leerling werkt: slordig rekenen, een vraag half
beantwoorden, of juist overzichtelijk uitwerken. Je ziet hoe vaak elke observatie bij deze toets
voorkwam, in totaal en per groep.

![Observaties bij een toets](docs/images/readme/observaties.png)

**Van observatie naar opdracht.** De observaties van het nakijken, en als je wilt ook een
cijfergrens, bepalen welke opdracht elke leerling krijgt. Maatwerk maakt ze in één keer, met de naam
van de leerling erop.

![Opdrachten genereren op basis van observaties](docs/images/readme/observaties-opdrachten.png)

**Doorlopende leerlijn.** De sectie legt vast welke onderwerpen in welke klas en periode aan bod
komen, van de brugklas tot het examen. Komt een onderwerp later terug, dan staat het er als
herhaling. Bij het maken van een toets staan de onderwerpen van die periode bovenaan.

![De doorlopende leerlijn van wiskunde in de onderbouw](docs/images/readme/leerlijn.png)

## Wat Maatwerk doet

- **Toetsen en PO's:** punten en een niveau per vraag, herkansingen en inhaaltoetsen, rubrics voor
  praktische opdrachten, en cijfers volgens de afspraken van je school (weging, afronding).
- **Taxonomie:** per toets RTTI, OBIT, Bloom of geen. De sectie schrijft de uitleg en het leeradvies
  die leerlingen in het rapport lezen.
- **Cijferbepaling:** per toets de N-term, een cesuur, goed per punt of fout per punt. Een klas
  havo/vwo kan voor dezelfde toets twee cijfers krijgen, een voor havo en een voor vwo.
- **Analyses** per toets, groep, jaarlaag en leerling, ook over de jaren heen.
- **Onderwerpen:** voor de meeste vakken op vmbo, havo en vwo staan de domeinen en eindtermen
  van het examenprogramma klaar. De sectie zet er haar eigen onderwerpen onder en maakt eigen
  domeinen voor de onderbouw. Voor wiskunde en natuurkunde op havo en vwo doet Maatwerk een
  voorstel. Vragen en opdrachten koppel je aan die onderwerpen.
- **Doorlopende leerlijn** per vak en schoolsoort: hoofdstukken en onderwerpen per klas en
  periode, met wat nog niet is ingepland.
- **Vakken en secties:** elk vak met zijn wettelijke vakcode, eigen vakken voor de onderbouw, en
  schoolsoorten of vakken die samen toetsen maken, zoals vwo en gymnasium of wiskunde A en C.
- **Observaties en opdrachten:** herbruikbare observaties, een eigen opdrachtenbank met een
  editor en live voorbeeld, en opdrachten op maat voor de hele groep tegelijk.
- **Samen in één sectie:** docenten, sectievoorzitter en -secretaris, elk met eigen rechten en
  een eigen pincode. Wijzigingen van collega's verschijnen meteen, en Maatwerk overschrijft
  nooit ongemerkt het werk van een ander.
- **AI-assistent (optioneel)** in de opdrachteneditor, via een AI-programma dat de docent zelf
  op de computer heeft, zoals Claude Code. Namen, cijfers en scores van leerlingen gaan nooit
  mee. De school kan de assistent uitzetten.

## Voor schoolleiding en ICT

- **Geen server, geen account in de cloud.** Maatwerk is een programma op de computer van de
  docent. Alle gegevens staan in één gedeelde map van de school, bijvoorbeeld in OneDrive.
- **De gegevens blijven van de school.** Maatwerk stuurt zelf niets naar ons of naar anderen
  en verzamelt geen gebruiksgegevens. Alleen als een docent de AI-assistent gebruikt, gaat de
  tekst van die opdracht naar de AI-dienst van de docent. De bestanden in de map zijn
  versleuteld, zodat ze niet buiten Maatwerk te lezen of te wijzigen zijn.
- **Back-ups** maakt Maatwerk zelf: dagelijkse snapshots in de map. De versiegeschiedenis van
  OneDrive is het vangnet daaronder.
- **Open source** (AGPL-3.0): de broncode is openbaar en te controleren.

## Installeren

Maatwerk werkt met één gedeelde map voor alle secties die meedoen, die op de computer van elke docent
gesynchroniseerd is, bijvoorbeeld een map in Microsoft Teams of SharePoint. Zo zet je die map
op je computer:

1. Ga in Teams naar het team en het kanaal met de map van Maatwerk, en open het tabblad met de
   gedeelde bestanden.
2. Kies in de menubalk boven de bestanden (met Delen, Koppeling kopiëren, Snelkoppeling
   toevoegen, …) de optie **Synchroniseren**. Die zit vaak verborgen onder de puntjes (…).
3. Open de Verkenner (Windows) of de Finder (macOS). Links in de navigatiebalk staat nu de
   naam van je school of organisatie; klik erop.
4. Klik met de rechtermuisknop op de map van Maatwerk en kies **Map altijd bewaren op dit
   apparaat** (OneDrive). Zo staat alles op je computer en hoeft Maatwerk nooit te wachten.
5. Open de map en start Maatwerk met het programma in die map (Windows). Op een Mac kies je
   de map bij de eerste start van Maatwerk.

De beheerder zet het programma één keer in de map. Download de nieuwste versie
bij
[Releases](https://github.com/Open-Beta-Onderwijs/Maatwerk/releases/latest):

- **Windows:** `maatwerk.exe`, één bestand zonder installatie. Zet het in de gedeelde map.
- **macOS:** `Maatwerk-macos-universal.dmg` (Apple Silicon en Intel).
- **Linux:** een AppImage of een `.deb`.

De volledige uitleg (controlegetallen, de eerste start op een Mac, de gedeelde map onder Linux,
back-ups en problemen oplossen) staat in [`docs/install.md`](docs/install.md) (Engels). Wat
beheerders doen (een nieuwe versie, beheerders en pincodes, herstelcodes, snapshots) staat in
[`docs/admin-procedures.md`](docs/admin-procedures.md) (Engels).

## Makers en licentie

Maatwerk is gemaakt door Matthias Kortleven.

Copyright © 2026 Open Beta Onderwijs - Matthias Kortleven.

Maatwerk is vrije software onder de GNU Affero General Public License, versie 3 of later
(`AGPL-3.0-or-later`, zie [`LICENSE`](LICENSE)), zonder enige garantie. De onderdelen van
derden staan in `THIRD_PARTY_LICENSES.md` en `THIRD_PARTY_NOTICES.txt`; wat je meegeeft als
je Maatwerk verspreidt, staat in [`docs/install.md`](docs/install.md#licence-and-distribution).

De domeinen, subdomeinen en eindtermen komen uit de dataset Examenprogramma's van SLO
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.nl)). Maatwerk heeft de gegevens
geselecteerd, omgezet en waar nodig gecorrigeerd. SLO is niet betrokken bij Maatwerk.

Broncode: <https://github.com/Open-Beta-Onderwijs/Maatwerk>.

## Ontwikkelen

Maatwerk is gebouwd met Rust, Tauri 2 en TypeScript. Voor ontwikkelaars (Engels):
[`docs/dev-setup.md`](docs/dev-setup.md).
