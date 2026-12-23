// SPDX-License-Identifier: AGPL-3.0-or-later
// Fixed content of the `demo` fixture (tools/fixtures/demo.mjs, PLAN.md M1.1 decisions 24 and
// 30-37): made-up names, docenten, wiskunde exam topics, observaties and opdrachten. Every name is
// invented; combinations are drawn with a seeded PRNG.

export const VOORNAMEN_V = [
  'Anna',
  'Amira',
  'Benthe',
  'Bo',
  'Charlotte',
  'Daphne',
  'Demi',
  'Elif',
  'Emma',
  'Esmée',
  'Eva',
  'Fenna',
  'Fleur',
  'Hanna',
  'Iris',
  'Isa',
  'Jasmijn',
  'Julia',
  'Lieke',
  'Lina',
  'Lisa',
  'Lotte',
  'Maud',
  'Meryem',
  'Mila',
  'Nina',
  'Noor',
  'Nora',
  'Olivia',
  'Puck',
  'Roos',
  'Sanne',
  'Sara',
  'Sofie',
  'Tess',
  'Vera',
  'Yara',
  'Zoë',
  'Fatma',
  'Hiba',
];
export const VOORNAMEN_M = [
  'Adam',
  'Ayoub',
  'Bas',
  'Bram',
  'Casper',
  'Daan',
  'Dex',
  'Emir',
  'Finn',
  'Floris',
  'Gijs',
  'Hugo',
  'Ilias',
  'Jasper',
  'Jesse',
  'Joep',
  'Julian',
  'Kai',
  'Lars',
  'Levi',
  'Liam',
  'Luuk',
  'Mats',
  'Max',
  'Milan',
  'Mohammed',
  'Noah',
  'Olivier',
  'Pim',
  'Quinten',
  'Ruben',
  'Sem',
  'Siem',
  'Stijn',
  'Teun',
  'Thijs',
  'Tim',
  'Vince',
  'Yusuf',
  'Wessel',
];
/** First names for students with geslacht X (rare). */
export const VOORNAMEN_X = ['Robin', 'Sam', 'Charlie', 'Jip', 'Noa', 'Kim'];

/** [tussenvoegsel, achternaam]: common Dutch surnames and a mix of other origins. */
export const ACHTERNAMEN = [
  ['de', 'Jong'],
  ['', 'Jansen'],
  ['de', 'Vries'],
  ['van den', 'Berg'],
  ['van', 'Dijk'],
  ['', 'Bakker'],
  ['', 'Visser'],
  ['', 'Smit'],
  ['', 'Meijer'],
  ['de', 'Boer'],
  ['', 'Mulder'],
  ['de', 'Groot'],
  ['', 'Bos'],
  ['', 'Vos'],
  ['', 'Peters'],
  ['', 'Hendriks'],
  ['van', 'Leeuwen'],
  ['', 'Dekker'],
  ['', 'Brouwer'],
  ['de', 'Wit'],
  ['', 'Dijkstra'],
  ['', 'Smits'],
  ['de', 'Graaf'],
  ['van der', 'Meer'],
  ['van der', 'Linden'],
  ['', 'Kok'],
  ['', 'Jacobs'],
  ['de', 'Haan'],
  ['', 'Vermeulen'],
  ['van den', 'Heuvel'],
  ['van der', 'Veen'],
  ['van den', 'Broek'],
  ['de', 'Bruijn'],
  ['', 'Schouten'],
  ['', 'Willems'],
  ['van', 'Vliet'],
  ['', 'Hoekstra'],
  ['', 'Maas'],
  ['', 'Verhoeven'],
  ['', 'Koster'],
  ['van', 'Beek'],
  ['', 'Prins'],
  ['', 'Blom'],
  ['', 'Huisman'],
  ['', 'Peeters'],
  ['', 'Kuipers'],
  ['van', 'Wijk'],
  ['', 'Postma'],
  ['', 'Kramer'],
  ['', 'Veenstra'],
  ['', 'Wouters'],
  ['van', 'Rijn'],
  ['', 'Bosman'],
  ['ten', 'Brink'],
  ['', 'Mertens'],
  ['', 'Sanders'],
  ['van', 'Dam'],
  ['', 'Timmermans'],
  ['', 'Groen'],
  ['', 'Koning'],
  ['', 'Yılmaz'],
  ['', 'Kaya'],
  ['', 'Demir'],
  ['', 'Çelik'],
  ['', 'Şahin'],
  ['El', 'Amrani'],
  ['', 'Bouzid'],
  ['El', 'Idrissi'],
  ['', 'Benali'],
  ['', 'Haddou'],
  ['', 'Nguyen'],
  ['', 'Tran'],
  ['', 'Kowalski'],
  ['', 'Nowak'],
  ['', 'Wiśniewska'],
  ['', 'Pinas'],
  ['', 'Doelwijt'],
  ['', 'Ramdin'],
  ['', 'Mohan'],
  ['', 'Rodrigues'],
  ['', 'Haddad'],
  ['', 'Osman'],
  ['', 'Ahmadi'],
  ['', 'Novak'],
  ['', 'Rossi'],
];

/**
 * Docenten (decision 35): five active wiskunde docenten (one voorzitter, one secretaris) and two
 * who taught in past years. `vanaf`/`tot` are the first and last school year they teach (index
 * into the demo's years); `rol` names the demo role picker's account.
 */
export const DOCENTEN = [
  {
    id: 'gebr-1630454400001',
    voornaam: 'Marieke',
    tussenvoegsel: '',
    achternaam: 'Hoogland',
    afkorting: 'HOO',
    kleur: '#2e86de',
    schoolsoort: ['Havo', 'Vwo', 'Gymnasium'],
    vanaf: 0,
    tot: 5,
    rol: 'voorzitter',
  },
  {
    id: 'gebr-1630454400002',
    voornaam: 'Joost',
    tussenvoegsel: 'van',
    achternaam: 'Dalen',
    afkorting: 'DAL',
    kleur: '#27ae60',
    schoolsoort: ['Havo', 'Vwo'],
    vanaf: 0,
    tot: 5,
    rol: 'docent',
  },
  {
    id: 'gebr-1630454400003',
    voornaam: 'Samira',
    tussenvoegsel: '',
    achternaam: 'Bennani',
    afkorting: 'BEN',
    kleur: '#8e44ad',
    schoolsoort: ['Vwo', 'Gymnasium'],
    vanaf: 0,
    tot: 5,
    rol: 'secretaris',
  },
  {
    id: 'gebr-1630454400004',
    voornaam: 'Pieter',
    tussenvoegsel: 'de',
    achternaam: 'Lange',
    afkorting: 'LAN',
    kleur: '#d35400',
    schoolsoort: ['Havo'],
    vanaf: 2,
    tot: 5,
  },
  {
    id: 'gebr-1630454400005',
    voornaam: 'Lotte',
    tussenvoegsel: '',
    achternaam: 'Verbeek',
    afkorting: 'VER',
    kleur: '#16a085',
    schoolsoort: ['Havo', 'Vwo'],
    vanaf: 3,
    tot: 5,
  },
  {
    id: 'gebr-1630454400006',
    voornaam: 'Henk',
    tussenvoegsel: '',
    achternaam: 'Ruijter',
    afkorting: 'RUI',
    kleur: '#7f8c8d',
    schoolsoort: ['Havo', 'Vwo'],
    vanaf: 0,
    tot: 2,
  },
  {
    id: 'gebr-1630454400007',
    voornaam: 'Ingrid',
    tussenvoegsel: '',
    achternaam: 'Kooistra',
    afkorting: 'KOO',
    kleur: '#c0392b',
    schoolsoort: ['Vwo', 'Gymnasium'],
    vanaf: 0,
    tot: 3,
  },
];

/** Exam topics per onderbouw jaarlaag: six toetsen (decision 34). */
export const ONDERBOUW_TOPICS = {
  1: ['Getallen', 'Ruimtefiguren', 'Verhoudingen', 'Hoeken en lijnen', 'Grafieken', 'Formules'],
  2: [
    'Haakjes en negatieve getallen',
    'Lineaire verbanden',
    'Oppervlakte en inhoud',
    'Vergelijkingen',
    'Pythagoras',
    'Statistiek',
  ],
  3: [
    'Machten en wortels',
    'Kwadratische formules',
    'Gelijkvormigheid',
    'Goniometrie',
    'Ongelijkheden',
    'Exponentiële groei',
  ],
};

/**
 * Bovenbouw topics per track and jaarlaag: four toetsen and the PO title (decision 34). Track
 * `HA`/`HB` is havo A/B; `VAC` the shared vwo/gym A and C exam (decision 33), `VB`, `VD`.
 */
export const BOVENBOUW_TOPICS = {
  HA: {
    4: [
      'Formules en grafieken',
      'Statistiek',
      'Procenten en indexcijfers',
      'Combinatoriek',
      'Statistisch onderzoek',
    ],
    5: [
      'Exponentiële verbanden',
      'Kansrekening',
      'Veranderingen',
      'Normale verdeling',
      'Modelleren met data',
    ],
  },
  HB: {
    4: [
      'Functies en grafieken',
      'Vergelijkingen en ongelijkheden',
      'Meetkunde met coördinaten',
      'Differentiëren',
      'Wiskundig modelleren',
    ],
    5: [
      'Exponentiële en logaritmische functies',
      'Goniometrische functies',
      'Afgeleide functies',
      'Vectoren',
      'Optimaliseren',
    ],
  },
  VAC: {
    4: ['Formules en verbanden', 'Statistiek', 'Combinatoriek', 'Rijen', 'Statistisch onderzoek'],
    5: [
      'Exponentiële groei',
      'Kansverdelingen',
      'Veranderingen',
      'Logaritmen',
      'Modelleren met data',
    ],
    6: [
      'Normale verdeling',
      'Hypothesen toetsen',
      'Formules herleiden',
      'Examentraining',
      'Eigen onderzoek',
    ],
  },
  VB: {
    4: ['Functies', 'Differentiëren', 'Goniometrie', 'Vergelijkingen', 'Wiskundig modelleren'],
    5: [
      'Exponentiële en logaritmische functies',
      'Kettingregel',
      'Integreren',
      'Meetkunde',
      'Optimaliseren',
    ],
    6: [
      'Primitiveren en oppervlakte',
      'Goniometrische formules',
      'Bewegingsvergelijkingen',
      'Examentraining',
      'Eigen onderzoek',
    ],
  },
  VD: {
    4: [
      'Bewijzen in de meetkunde',
      'Complexe getallen',
      'Kansrekening',
      'Matrices',
      'Onderzoeksopdracht',
    ],
    5: [
      'Differentiaalvergelijkingen',
      'Rijen en reeksen',
      'Vectoren in de ruimte',
      'Kegelsneden',
      'Onderzoeksopdracht',
    ],
    6: [
      'Statistiek en toetsen',
      'Complexe functies',
      'Lineaire algebra',
      'Wiskundige modellen',
      'Onderzoeksopdracht',
    ],
  },
};

const ALL_WIS = ['x-wisob', '1024', '1025', '1026', '1027'];
const ALL_SOORT = ['Havo', 'Vwo', 'Gymnasium'];

/** Toets observaties (decision 35); `weak` is how strongly they follow a low grade. */
/**
 * RTTI-uitleg and leeradvies on the rapport (templates/rtti/<vak>_<jaarlaag>.json), the same for
 * every vak and jaarlaag; boundaries in percent of the points per category (M1.1c: the README rapport).
 */
export const RTTI_TEMPLATE = {
  uitleg: {
    R: 'Reproductie: kennis en vaardigheden die je letterlijk zo hebt geleerd.',
    T1: 'Training: opgaven zoals je ze in de les en het huiswerk hebt geoefend.',
    T2: 'Transfer: wat je hebt geleerd toepassen in een nieuwe situatie.',
    I: 'Inzicht: zelf een aanpak bedenken en uitleggen waarom die werkt.',
  },
  leeradvies: {
    R: {
      laag: 'Leer de regels en formules uit de samenvatting en overhoor jezelf met de flitskaarten.',
      midden: 'Je kent de meeste regels; herhaal de regels die je bij deze toets miste.',
      hoog: '',
    },
    T1: {
      laag: 'Maak de oefenopgaven van de paragraaf opnieuw en kijk ze stap voor stap na.',
      midden: 'Oefen de opgavetypen waar je punten liet liggen nog een keer, zonder voorbeeld.',
      hoog: '',
    },
    T2: {
      laag: 'Lees de vraag twee keer en schrijf op welke stof erbij hoort voor je begint.',
      midden: 'Oefen met de gemengde opgaven aan het eind van het hoofdstuk.',
      hoog: '',
    },
    I: {
      laag: 'Maak bij een lastige opgave eerst een schets of een plan, en vraag om feedback daarop.',
      midden: 'Leg na een opgave in je eigen woorden uit waarom je aanpak werkt.',
      hoog: '',
    },
  },
  grenswaarden: Object.fromEntries(
    ['R', 'T1', 'T2', 'I'].map((t) => [t, { laag_midden: 50, midden_hoog: 75 }]),
  ),
};

export const OBSERVATIES = [
  {
    id: 'obs-demo-rekenfout',
    naam: 'Rekenfout',
    icon: '🧮',
    subjects: ALL_WIS,
    jaarlagen: [],
    weak: 1,
    uitleg: 'De aanpak klopt, maar onderweg ging een berekening mis.',
    leeradvies: 'Controleer je antwoord door het terug te rekenen of af te schatten.',
  },
  {
    id: 'obs-demo-tussenstappen',
    naam: 'Tussenstappen ontbreken',
    icon: '✏️',
    subjects: ALL_WIS,
    jaarlagen: [],
    weak: 1.2,
    uitleg: 'Het antwoord staat er, maar hoe je eraan komt is niet te volgen.',
    leeradvies: 'Schrijf elke stap op een nieuwe regel: wat je doet en waarom.',
  },
  {
    id: 'obs-demo-haakjes',
    naam: 'Haakjes verkeerd uitgewerkt',
    icon: '⚠️',
    subjects: ['x-wisob', '1024', '1025'],
    jaarlagen: ['2', '3', '4'],
    weak: 1.3,
    uitleg: 'Bij het wegwerken van haakjes ging een teken of een term verloren.',
    leeradvies: 'Vermenigvuldig elke term binnen de haakjes en let op het minteken ervoor.',
  },
  {
    id: 'obs-demo-formule',
    naam: 'Formule verkeerd toegepast',
    icon: '📐',
    subjects: ALL_WIS,
    jaarlagen: [],
    weak: 1.4,
    uitleg: 'De juiste formule is gekozen, maar de getallen staan op de verkeerde plek.',
    leeradvies: 'Schrijf eerst op wat elke letter in de formule betekent en vul dan pas in.',
  },
  {
    id: 'obs-demo-afronden',
    naam: 'Afronden of eenheid vergeten',
    icon: '📏',
    subjects: ['x-wisob', '1024', '1026'],
    jaarlagen: [],
    weak: 0.8,
    uitleg: 'Het antwoord is niet afgerond zoals gevraagd, of de eenheid ontbreekt.',
    leeradvies: 'Lees aan het eind de vraag nog eens: hoe nauwkeurig, en in welke eenheid?',
  },
  {
    id: 'obs-demo-grafiek',
    naam: 'Grafiek onvolledig',
    icon: '📈',
    subjects: ALL_WIS,
    jaarlagen: [],
    weak: 1,
    uitleg: 'Assen, schaalverdeling of namen bij de grafiek ontbreken.',
    leeradvies: 'Zet bij elke grafiek namen en eenheden bij de assen en kies een handige schaal.',
  },
  {
    id: 'obs-demo-lezen',
    naam: 'Vraag niet goed gelezen',
    icon: '👀',
    subjects: ALL_WIS,
    jaarlagen: [],
    weak: 0.9,
    uitleg: 'Het antwoord past bij een andere vraag dan die gesteld werd.',
    leeradvies: 'Onderstreep wat er gevraagd wordt voordat je begint.',
  },
  {
    id: 'obs-demo-gr',
    naam: 'Rekenmachine verkeerd gebruikt',
    icon: '🔢',
    subjects: ['1024', '1025', '1026', '1027'],
    jaarlagen: ['4', '5', '6'],
    weak: 1.1,
    uitleg: 'Een functie van de grafische rekenmachine is verkeerd ingesteld of gebruikt.',
    leeradvies:
      'Noteer welke optie je gebruikt (intersect, zero, …) en controleer de instellingen.',
  },
].map((o) => ({ ...o, schoolsoort: ALL_SOORT, toetstypes: ['toets'] }));

/** PO observaties for the wiskunde rubric. */
export const PO_OBSERVATIES = [
  {
    id: 'obs-demo-po-vraag',
    naam: 'Onderzoeksvraag onduidelijk',
    icon: '❓',
    uitleg: 'Wat er onderzocht wordt, is niet scherp geformuleerd.',
    leeradvies: 'Formuleer één vraag die je met je gegevens kunt beantwoorden.',
  },
  {
    id: 'obs-demo-po-presentatie',
    naam: 'Sterke presentatie',
    icon: '🎤',
    uitleg: 'De resultaten zijn helder en overtuigend gepresenteerd.',
    leeradvies: '',
  },
].map((o) => ({
  ...o,
  schoolsoort: ALL_SOORT,
  subjects: ['1024', '1025', '1026', '1027'],
  jaarlagen: ['4', '5', '6'],
  toetstypes: ['po'],
}));

const niveaus = (rows) => rows.map(([min, max, titel, uitleg]) => ({ min, max, titel, uitleg }));

/** The wiskunde PO rubric, used by every bovenbouw PO. */
export const RUBRIC = {
  id: 'rubric-demo-wiskunde-po',
  naam: 'Praktische opdracht wiskunde',
  beschrijving: 'Onderzoek in tweetallen of drietallen, met verslag.',
  subject: 'wi',
  schoolsoort: ALL_SOORT,
  jaarlagen: ['4', '5', '6'],
  obs_ids: ['obs-demo-po-vraag', 'obs-demo-po-presentatie'],
  categories: [
    {
      id: 'cat-aanpak',
      naam: 'Onderzoeksaanpak',
      max: 10,
      soort: 'normaal',
      obs_ids: ['obs-demo-po-vraag'],
      niveaus: niveaus([
        [0, 3, 'Onvoldoende', 'Vraag en aanpak ontbreken of passen niet bij elkaar.'],
        [4, 7, 'Voldoende', 'Een bruikbare vraag met een passende aanpak.'],
        [
          8,
          10,
          'Goed',
          'Een scherpe vraag, een doordachte aanpak en een verantwoorde keuze van methoden.',
        ],
      ]),
    },
    {
      id: 'cat-uitwerking',
      naam: 'Wiskundige uitwerking',
      max: 15,
      soort: 'normaal',
      obs_ids: [],
      niveaus: niveaus([
        [0, 5, 'Onvoldoende', 'Berekeningen ontbreken of bevatten veel fouten.'],
        [6, 11, 'Voldoende', 'Berekeningen grotendeels juist en te volgen.'],
        [12, 15, 'Goed', 'Juist, volledig en helder genoteerd.'],
      ]),
    },
    {
      id: 'cat-verslag',
      naam: 'Verslag en presentatie',
      max: 10,
      soort: 'normaal',
      obs_ids: ['obs-demo-po-presentatie'],
      niveaus: niveaus([
        [0, 3, 'Onvoldoende', 'Onoverzichtelijk of onvolledig.'],
        [4, 7, 'Voldoende', 'Overzichtelijk met de belangrijkste onderdelen.'],
        [8, 10, 'Goed', 'Overzichtelijk, compleet en met een heldere conclusie.'],
      ]),
    },
  ],
};

/**
 * Opdrachten (decision 35): realistic wiskunde topics. `obs` are the observaties they remedy,
 * `typ` the uitleg and opgaven (Typst, docs/assignment-format.md).
 */
export const OPDRACHTEN = [
  {
    naam: 'Haakjes wegwerken',
    vakken: ['x-wisob', '1024', '1025'],
    jaarlagen: ['2', '3', '4'],
    obs: ['obs-demo-haakjes'],
    beschrijving: 'Oefenen met haakjes wegwerken, ook met een minteken ervoor.',
    uitleg:
      '  Bij haakjes wegwerken vermenigvuldig je het getal voor de haakjes met *elke* term erbinnen.\n\n  #formule_blok(name: [Haakjes wegwerken])[$a(b + c) = a b + a c$]\n  #belangrijk_blok[Staat er een minteken voor de haakjes? Dan klapt het teken van elke term om: $-(x - 3) = -x + 3$.]\n  #voorbeeld_blok(name: [Twee keer haakjes])[$(x + 2)(x + 5) = x^2 + 5x + 2x + 10 = x^2 + 7x + 10$]',
    opgaven: [
      [
        'Enkele haakjes',
        [
          [1, '$3(x + 4)$', '$3x + 12$'],
          [1, '$-2(x - 5)$', '$-2x + 10$'],
          [2, '$4(2x - 1) - (x + 3)$', '$7x - 7$'],
        ],
      ],
      [
        'Dubbele haakjes',
        [
          [2, '$(x + 3)(x + 4)$', '$x^2 + 7x + 12$'],
          [2, '$(2x - 1)(x + 5)$', '$2x^2 + 9x - 5$'],
          [2, '$(x - 6)^2$', '$x^2 - 12x + 36$'],
        ],
      ],
    ],
  },
  {
    naam: 'Rekenen met breuken',
    vakken: ['x-wisob'],
    jaarlagen: ['1', '2'],
    obs: ['obs-demo-rekenfout'],
    beschrijving: 'Breuken optellen, aftrekken en vermenigvuldigen, met controle door schatten.',
    uitleg:
      '  Breuken tel je op door ze eerst gelijknamig te maken.\n\n  #voorbeeld_blok(name: [Gelijknamig maken])[$1/3 + 1/4 = 4/12 + 3/12 = 7/12$]\n  #belangrijk_blok[Controleer je antwoord met een schatting: $1/3 + 1/4$ is iets meer dan een half.]',
    opgaven: [
      [
        'Optellen en aftrekken',
        [
          [1, '$2/5 + 1/5$', '$3/5$'],
          [2, '$3/4 - 1/6$', '$7/12$'],
          [2, '$1 1/2 + 2/3$', '$2 1/6$'],
        ],
      ],
      [
        'Vermenigvuldigen',
        [
          [1, '$2/3 dot 3/4$', '$1/2$'],
          [
            2,
            'Een recept voor 4 personen gebruikt $3/4$ liter melk. Hoeveel liter is nodig voor 6 personen?',
            '$9/8$ liter, ruim een liter',
          ],
        ],
      ],
    ],
  },
  {
    naam: 'Netjes noteren: tussenstappen',
    vakken: ['x-wisob', '1024', '1025', '1026'],
    jaarlagen: [],
    obs: ['obs-demo-tussenstappen', 'obs-demo-lezen'],
    beschrijving: 'Een aanpak in stappen: lezen, plannen, uitrekenen en controleren.',
    uitleg:
      '  Een goed antwoord laat zien *hoe* je eraan komt. Werk in vier stappen:\n\n  + Lees de vraag en onderstreep wat er gevraagd wordt.\n  + Schrijf op welke gegevens en formules je gebruikt.\n  + Reken uit, elke stap op een nieuwe regel.\n  + Controleer: past het antwoord bij de vraag?',
    opgaven: [
      [
        'Stap voor stap',
        [
          [
            2,
            'Een fietser rijdt 18 km in 45 minuten. Bereken de gemiddelde snelheid in km/u. Noteer elke stap.',
            '$45$ min $= 0.75$ u, dus $18 / 0.75 = 24$ km/u',
          ],
          [
            2,
            'Los op: $3x + 7 = 25$. Schrijf bij elke stap wat je doet.',
            '$3x = 18$ (min 7), $x = 6$ (delen door 3)',
          ],
        ],
      ],
      [
        'Wat wordt er gevraagd?',
        [
          [
            1,
            'Lees: "Hoeveel procent is de prijs gestegen van 40 naar 50 euro?" Onderstreep wat er gevraagd wordt en geef het antwoord.',
            '25%',
          ],
        ],
      ],
    ],
  },
  {
    naam: 'De stelling van Pythagoras',
    vakken: ['x-wisob'],
    jaarlagen: ['2', '3'],
    obs: ['obs-demo-formule'],
    beschrijving: 'Pythagoras toepassen: eerst de schuine zijde vinden, dan invullen.',
    uitleg:
      '  In een rechthoekige driehoek met rechthoekszijden $a$ en $b$ en schuine zijde $c$ geldt:\n\n  #formule_blok(name: [Pythagoras])[$a^2 + b^2 = c^2$]\n  #belangrijk_blok[De schuine zijde ligt altijd tegenover de rechte hoek. Zoek die eerst.]',
    opgaven: [
      [
        'Schuine zijde',
        [
          [
            2,
            'De rechthoekszijden zijn 6 cm en 8 cm. Bereken de schuine zijde.',
            '$sqrt(36 + 64) = 10$ cm',
          ],
          [
            2,
            'De rechthoekszijden zijn 5 cm en 7 cm. Bereken de schuine zijde in één decimaal.',
            '$sqrt(74) approx 8.6$ cm',
          ],
        ],
      ],
      [
        'Rechthoekszijde',
        [
          [
            3,
            'Een ladder van 4,0 m staat 1,2 m van een muur. Hoe hoog komt de ladder? Rond af op cm.',
            '$sqrt(16 - 1.44) approx 3.82$ m',
          ],
        ],
      ],
    ],
  },
  {
    naam: 'Lineaire formules opstellen',
    vakken: ['x-wisob', '1024'],
    jaarlagen: ['2', '3', '4'],
    obs: ['obs-demo-formule', 'obs-demo-grafiek'],
    beschrijving: 'Van tabel of verhaal naar een formule van de vorm y = ax + b.',
    uitleg:
      '  Een lineaire formule heeft de vorm $y = a x + b$: $b$ is het startgetal, $a$ het hellingsgetal.\n\n  #formule_blok(name: [Hellingsgetal])[$a = (Delta y) / (Delta x)$]',
    opgaven: [
      [
        'Uit een tabel',
        [
          [
            2,
            'Bij $x = 0$ is $y = 4$, bij $x = 3$ is $y = 13$. Stel de formule op.',
            '$y = 3x + 4$',
          ],
        ],
      ],
      [
        'Uit een verhaal',
        [
          [
            2,
            'Een taxi rekent 3,50 euro instaptarief en 2,20 euro per km. Stel een formule op voor de prijs $P$ bij $k$ km.',
            '$P = 2.2k + 3.5$',
          ],
          [1, 'Wat kost een rit van 12 km?', '$29.90$ euro'],
        ],
      ],
    ],
  },
  {
    naam: 'Grafieken tekenen en aflezen',
    vakken: ['x-wisob', '1024', '1025'],
    jaarlagen: [],
    obs: ['obs-demo-grafiek'],
    beschrijving: 'Een complete grafiek: assen, schaal, namen en eenheden.',
    uitleg:
      '  Een grafiek is pas compleet met:\n\n  - een naam en eenheid bij elke as;\n  - een gelijkmatige schaalverdeling;\n  - punten die je met een vloeiende lijn of rechte lijn verbindt.',
    opgaven: [
      [
        'Tekenen',
        [
          [
            3,
            'Teken de grafiek van $y = 2x - 1$ voor $x$ van $-2$ tot $3$. Zet namen bij de assen.',
            'Rechte lijn door $(-2, -5)$ en $(3, 5)$, assen benoemd',
          ],
          [1, 'Lees af bij welke $x$ de grafiek de $x$-as snijdt.', '$x = 0.5$'],
        ],
      ],
    ],
  },
  {
    naam: 'Afronden en eenheden',
    vakken: ['x-wisob', '1024', '1026'],
    jaarlagen: [],
    obs: ['obs-demo-afronden'],
    beschrijving: 'Afronden zoals gevraagd en de eenheid niet vergeten.',
    uitleg:
      '  Rond pas af aan het eind van een berekening, en lees in de vraag hoe nauwkeurig het moet.\n\n  #belangrijk_blok[Tussenantwoorden bewaar je in je rekenmachine; schrijf ze afgerond op, maar reken door met de exacte waarde.]',
    opgaven: [
      [
        'Afronden',
        [
          [1, 'Rond $3.14159$ af op twee decimalen.', '$3.14$'],
          [
            2,
            'Een cirkel heeft straal 4 cm. Bereken de oppervlakte in $"cm"^2$, afgerond op één decimaal.',
            '$50.3 "cm"^2$',
          ],
        ],
      ],
      [
        'Eenheden',
        [[2, 'Een tank bevat $2.5 "m"^3$ water. Hoeveel liter is dat?', '$2500$ liter']],
      ],
    ],
  },
  {
    naam: 'Exponentiële groei',
    vakken: ['1024', '1025', '1026'],
    jaarlagen: ['4', '5'],
    obs: ['obs-demo-formule'],
    beschrijving: 'Groeifactor bepalen en een exponentiële formule opstellen.',
    uitleg:
      '  Bij exponentiële groei wordt een hoeveelheid elke tijdseenheid met dezelfde factor vermenigvuldigd.\n\n  #formule_blok(name: [Exponentiële groei])[$N = b dot g^t$]\n  #voorbeeld_blok(name: [Procent per jaar])[Een groei van 4% per jaar geeft $g = 1.04$.]',
    opgaven: [
      [
        'Groeifactor',
        [
          [1, 'Een bedrag groeit met 3% per jaar. Wat is de groeifactor?', '$g = 1.03$'],
          [
            2,
            'Een bevolking daalt met 1,5% per jaar. Wat is de groeifactor per 10 jaar?',
            '$0.985^10 approx 0.860$',
          ],
        ],
      ],
      [
        'Formule opstellen',
        [
          [
            3,
            'In 2020 zijn er 800 vogels; het aantal groeit met 6% per jaar. Stel een formule op en bereken het aantal in 2030.',
            '$N = 800 dot 1.06^t$, in 2030 ongeveer 1433',
          ],
        ],
      ],
    ],
  },
  {
    naam: 'Differentiëren: de kettingregel',
    vakken: ['1025', '1027'],
    jaarlagen: ['5', '6'],
    obs: ['obs-demo-formule', 'obs-demo-tussenstappen'],
    beschrijving: 'De kettingregel stap voor stap: binnenste en buitenste functie.',
    uitleg:
      "  Bij een samengestelde functie $f(x) = g(h(x))$ differentieer je de buitenste en de binnenste functie.\n\n  #formule_blok(name: [Kettingregel])[$f'(x) = g'(h(x)) dot h'(x)$]\n  #voorbeeld_blok(name: [Een macht])[$f(x) = (3x + 1)^4$ geeft $f'(x) = 4(3x + 1)^3 dot 3 = 12(3x + 1)^3$.]",
    opgaven: [
      [
        'Kettingregel',
        [
          [2, 'Differentieer $f(x) = (2x - 5)^3$.', "$f'(x) = 6(2x - 5)^2$"],
          [2, 'Differentieer $f(x) = sqrt(4x + 1)$.', "$f'(x) = 2 / sqrt(4x + 1)$"],
          [3, 'Differentieer $f(x) = e^(x^2)$.', "$f'(x) = 2x e^(x^2)$"],
        ],
      ],
    ],
  },
  {
    naam: 'De grafische rekenmachine',
    vakken: ['1024', '1025', '1026'],
    jaarlagen: ['4', '5', '6'],
    obs: ['obs-demo-gr'],
    beschrijving: 'Snijpunten, nulpunten en extremen met de GR, en hoe je dat noteert.',
    uitleg:
      '  Noteer bij een GR-berekening altijd welke functie je invoert en welke optie je gebruikt.\n\n  #voorbeeld_blok(name: [Notatie])[$y_1 = x^2 - 4$, $y_2 = 2x$; optie intersect geeft $x approx -1.24$ en $x approx 3.24$.]',
    opgaven: [
      [
        'Snijpunten',
        [
          [
            2,
            'Bereken met de GR de snijpunten van $y = x^2 - 3$ en $y = x + 1$. Noteer je aanpak.',
            '$x approx -1.56$ en $x approx 2.56$',
          ],
        ],
      ],
      [
        'Extremen',
        [[2, 'Bereken met de GR de top van $y = -x^2 + 4x + 1$.', 'top $(2, 5)$, optie maximum']],
      ],
    ],
  },
];

/** Decimals inside `$…$` go through zero's `num` (decimal comma, set by lib.typ's setup). */
const commaMath = (s) =>
  s.replace(/\$[^$]*\$/g, (m) => m.replace(/(?<![\w.])\d+\.\d+/g, (n) => `#num("${n}")`));

/** The opdracht.typ text of an opdracht above (lib.typ API: opgave, vraag, blokken). */
export function opdrachtTyp(o) {
  return commaMath(opdrachtTypRaw(o));
}

function opdrachtTypRaw(o) {
  const opgaven = o.opgaven
    .map(([titel, vragen]) => {
      const vs = vragen
        .map(
          ([punten, tekst, antwoord]) =>
            `    #vraag(punten: ${punten}, antwoord: [${antwoord}])[${tekst}]`,
        )
        .join('\n');
      return `  #opgave(titel: "${titel}")[\n${vs}\n  ]`;
    })
    .join('\n');
  return (
    '#import "lib.typ": *\n\n#let setup_extra() = []\n\n' +
    `#let render_uitleg() = [\n${o.uitleg}\n]\n\n` +
    `#let render_opgaven() = [\n${opgaven}\n]\n`
  );
}
