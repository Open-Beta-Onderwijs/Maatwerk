# Maatwerk

**Toetsresultaten, RTTI-analyse en opdrachten op maat, voor docenten en secties in het
voortgezet onderwijs.**

Een spreadsheet weet niet wat een toets is. Elke sectie bouwt haar eigen Excel-bestand, met
formules die één collega begrijpt, tabbladen die uit de pas lopen en cijfers die net anders
worden afgerond dan afgesproken. Maatwerk kent toetsen, herkansingen, PO's, weging en RTTI: je
voert punten in, en de cijfers, analyses en rapporten volgen vanzelf, voor de hele sectie op
dezelfde manier. En Maatwerk stopt niet bij het cijfer. Wat je bij het nakijken ziet (een
rekenfout, een vergeten minteken, een vraag die niet goed gelezen is), leg je vast als
**observatie**. Daarna krijgt elke leerling met één klik een **opdracht** die past bij wat die
leerling fout deed, als nette PDF. Zo wordt nakijken het begin van de volgende les.

**[Probeer de demo →](https://open-beta-onderwijs.github.io/Maatwerk/demo/)** Een fictieve
school in je browser: geen installatie, en niets wordt opgeslagen.

## Zo ziet het eruit

**Scores invoeren.** Punten per vraag in een raster dat werkt als een spreadsheet: met het
toetsenbord, of geplakt uit Excel. Observaties zet je erbij met F1, F2, …

![Scores invoeren in het raster van een toets](docs/images/readme/scores-invoeren.png)

**RTTI-analyse.** Per toets en per groep: hoe scoort de klas op reproductie, training,
transfer en inzicht. Andere tabbladen tonen de cijferverdeling en welke vragen tegenvielen.

![RTTI-analyse van een toets](docs/images/readme/rtti-analyse.png)

**Van observatie naar opdracht.** De observaties van het nakijken bepalen welke opdracht elke
leerling krijgt. Maatwerk maakt ze in één keer, met de naam van de leerling erop.

![Opdrachten genereren op basis van observaties](docs/images/readme/observaties-opdrachten.png)

**Leerlingrapport.** Per leerling de punten per vraag naast het gemiddelde van de groep, de
observaties en een leeradvies per RTTI-categorie, als PDF om mee te geven of te bespreken.

![Een leerlingrapport als PDF](docs/images/readme/leerlingrapport.png)

## Wat Maatwerk doet

- **Toetsen en PO's:** punten en RTTI per vraag, herkansingen en inhaaltoetsen, rubrics voor
  praktische opdrachten, en cijfers volgens de afspraken van je school (n-term, weging,
  afronding).
- **Analyses** per toets, groep, jaarlaag en leerling, ook over de jaren heen.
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

Download de nieuwste versie bij
[Releases](https://github.com/Open-Beta-Onderwijs/Maatwerk/releases/latest):

- **Windows:** `maatwerk.exe`, één bestand zonder installatie. Zet het in de gedeelde map.
- **macOS:** `Maatwerk-macos-universal.dmg` (Apple Silicon en Intel).
- **Linux:** een AppImage of een `.deb`.

De volledige uitleg (controlegetallen, de eerste start op een Mac, de gedeelde map onder Linux,
back-ups en problemen oplossen) staat in [`docs/install.md`](docs/install.md) (Engels).

## Makers en licentie

Maatwerk is gemaakt door Matthias Kortleven, voor en met Open Beta Onderwijs.

Copyright © 2026 Open Beta Onderwijs - Matthias Kortleven.

Maatwerk is vrije software onder de GNU Affero General Public License, versie 3 of later
(`AGPL-3.0-or-later`, zie [`LICENSE`](LICENSE)), zonder enige garantie. De onderdelen van
derden staan in `THIRD_PARTY_LICENSES.md` en `THIRD_PARTY_NOTICES.txt`; wat je meegeeft als
je Maatwerk verspreidt, staat in [`docs/install.md`](docs/install.md#licence-and-distribution).
Broncode: <https://github.com/Open-Beta-Onderwijs/Maatwerk>.

## Ontwikkelen

Maatwerk is gebouwd met Rust, Tauri 2 en TypeScript. Voor ontwikkelaars (Engels):
[`docs/dev-setup.md`](docs/dev-setup.md).
