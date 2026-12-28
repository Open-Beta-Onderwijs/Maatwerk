// SPDX-License-Identifier: AGPL-3.0-or-later
// The onderwerpen and leerlijnen of the `demo` fixture (step M5.12, M5 decisions 64 and 182): the
// bovenbouw vakken with the suggestions of the catalogue loaded, wiskunde onderbouw with own
// domeinen, and a leerlijn per list that follows the toetsen. The ids come from the names, and
// nothing here draws from the generator's random numbers, so students and groups do not depend on it.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { meta, prng, writeJson } from './common.mjs';
import { BOVENBOUW_TOPICS, ONDERBOUW_TOPICS } from './demo-content.mjs';
import { WIS_OB } from './vakken.mjs';

const ASSETS = new URL('../../crates/maatwerk-core/assets/eindtermen/', import.meta.url);
const asset = (name) => JSON.parse(fs.readFileSync(new URL(name, ASSETS), 'utf8'));
const { programmas } = asset('programmas.json');
const { lijsten: suggesties } = asset('onderwerpen.json');

const HAVO = ['Havo'];
const VWO = ['Vwo', 'Gymnasium'];
const SOORTEN = { havo: HAVO, vwo: VWO };
const T0 = Date.UTC(2026, 7, 24, 8, 0, 0); // before the current school year

const hash = (s) => createHash('sha256').update(s).digest();
/** An id as the app makes them (`opaqueId`): prefix, time, six characters. */
function idOf(prefix, key) {
  const tail = BigInt(`0x${hash(`${prefix} ${key}`).toString('hex')}`).toString(36);
  return `${prefix}-${T0.toString(36)}-${tail.slice(-6)}`;
}
const programmaVan = (id) => {
  const p = programmas.find((x) => x.id === id);
  if (!p) throw new Error(`no programme ${id}`);
  return p;
};
/** The id of a domein or subdomein of a programme by its code. */
function codeId(programma, code) {
  for (const d of programmaVan(programma).domeinen)
    for (const x of [d, ...(d.subdomeinen ?? [])]) if (x.code === code) return x.id;
  throw new Error(`${programma} has no ${code}`);
}

// ── Wiskunde onderbouw: own domeinen ────────────────────────────────────────────────────────────

/**
 * [domein, [[subdomein, onderwerpen, prepares for (codes of wiskunde B, havo and vwo)]]]. A `+`
 * before the name: only in the list of vwo.
 */
const ONDERBOUW = [
  [
    'Getallen en verhoudingen',
    [
      [
        'Rekenen',
        ['Rekenvolgorde', 'Negatieve getallen', 'Rekenen met breuken', 'Schatten en afronden'],
      ],
      ['Verhoudingen', ['Verhoudingstabellen', 'Procenten', 'Rekenen met schaal']],
      [
        'Machten en wortels',
        ['Rekenregels voor machten', 'Wortels herleiden', 'Wetenschappelijke notatie'],
        ['B1', 'B1'],
      ],
    ],
  ],
  [
    'Algebra',
    [
      [
        'Rekenen met letters',
        [
          'Formules invullen',
          'Gelijksoortige termen',
          'Haakjes wegwerken',
          'Ontbinden in factoren',
          '+Merkwaardige producten',
        ],
        ['B1', 'B1'],
      ],
      [
        'Vergelijkingen en ongelijkheden',
        [
          'Lineaire vergelijkingen',
          'Vergelijkingen met haakjes',
          'Kwadratische vergelijkingen',
          'Lineaire ongelijkheden',
          'Kwadratische ongelijkheden',
        ],
        ['B2', 'B5'],
      ],
    ],
  ],
  [
    'Verbanden',
    [
      [
        'Tabellen en grafieken',
        ['Assenstelsel en coördinaten', 'Grafieken aflezen', 'Grafieken tekenen'],
        ['B1', 'B3'],
      ],
      [
        'Lineaire verbanden',
        ['Startgetal en hellingsgetal', 'Lineaire formule opstellen', 'Snijpunt van twee lijnen'],
        ['B1', 'B2'],
      ],
      [
        'Kwadratisch en exponentieel',
        ['Parabolen en hun top', 'Groeifactor en procent', 'Exponentiële formules'],
        ['B1', 'B2'],
      ],
    ],
  ],
  [
    'Meetkunde',
    [
      ['Hoeken', ['Hoeken meten en tekenen', 'Hoeken berekenen', 'F-hoeken en Z-hoeken']],
      ['Ruimtefiguren', ['Soorten ruimtefiguren', 'Aanzichten', 'Uitslagen']],
      [
        'Oppervlakte en inhoud',
        ['Oppervlakte berekenen', 'Inhoud berekenen', 'Eenheden omrekenen'],
      ],
      [
        'Driehoeken',
        [
          'Stelling van Pythagoras',
          '+Pythagoras in de ruimte',
          'Gelijkvormige driehoeken',
          'Vergrotingsfactor',
          'Tangens',
          'Sinus en cosinus',
        ],
        ['C1', 'E1'],
      ],
    ],
  ],
  [
    'Statistiek',
    [
      [
        'Gegevens verwerken',
        ['Diagrammen aflezen', 'Frequentietabellen', 'Gemiddelde, mediaan en modus'],
      ],
    ],
  ],
];

function onderbouwLijst(soort) {
  const vwo = soort === 'vwo';
  // The list of vwo was copied from that of havo ("Kopieer naar…"): own ids, with their herkomst.
  const van = (prefix, key) => {
    const bron = idOf(prefix, `havo ${key}`);
    return vwo ? { id: idOf(prefix, `vwo ${key}`), herkomst: bron } : { id: bron };
  };
  const domeinen = [];
  const onderwerpen = [];
  for (const [domein, subs] of ONDERBOUW) {
    const { id, ...rest } = van('dom', domein);
    const d = { id, naam: domein, ...rest, subdomeinen: [] };
    domeinen.push(d);
    for (const [sub, namen, codes] of subs) {
      const s = van('sub', sub);
      d.subdomeinen.push({ id: s.id, naam: sub, ...(s.herkomst && { herkomst: s.herkomst }) });
      const voor = codes && [codeId(`wiskunde-b-${soort}`, codes[vwo ? 1 : 0])];
      for (const n of namen) {
        const alleenVwo = n.startsWith('+');
        if (alleenVwo && !vwo) continue;
        const naam = n.replace('+', '');
        const o = alleenVwo ? { id: idOf('ow', `vwo ${naam}`) } : van('ow', naam);
        onderwerpen.push({
          id: o.id,
          onder: s.id,
          naam,
          ...(o.herkomst && { herkomst: o.herkomst }),
          ...(voor && { bereidtVoorOp: voor }),
        });
      }
    }
  }
  return { vak: WIS_OB, soort, programma: null, domeinen, onderwerpen };
}

/** A list with every suggestion of the programme loaded. */
function geladenLijst(vak, soort, programma) {
  const { onderwerpen } = suggesties.find((l) => l.programma === programma);
  return {
    vak,
    soort,
    programma,
    domeinen: [],
    onderwerpen: onderwerpen
      .filter((o) => o.tm === null)
      .map((o) => ({ id: idOf('ow', o.id), onder: o.onder, naam: o.naam, bron: o.id })),
  };
}

const LIJSTEN = [
  onderbouwLijst('havo'),
  onderbouwLijst('vwo'),
  geladenLijst('1024', 'havo', 'wiskunde-a-havo'),
  geladenLijst('1025', 'havo', 'wiskunde-b-havo'),
  geladenLijst('1024', 'vwo', 'wiskunde-a-vwo'),
  geladenLijst('1025', 'vwo', 'wiskunde-b-vwo'),
  geladenLijst('1026', 'vwo', 'wiskunde-c-vwo'),
  geladenLijst('1027', 'vwo', 'wiskunde-d-vwo'),
];

// ── What each toets is about ────────────────────────────────────────────────────────────────────

/**
 * The onderwerpen of a toets by its topic. A string: the name in every list of the toets that has
 * it; a pair: the names in wiskunde A and in wiskunde C.
 */
export const TOETS_ONDERWERPEN = {
  1: {
    Getallen: [
      'Rekenvolgorde',
      'Negatieve getallen',
      'Rekenen met breuken',
      'Schatten en afronden',
    ],
    Ruimtefiguren: ['Soorten ruimtefiguren', 'Aanzichten', 'Uitslagen'],
    Verhoudingen: ['Verhoudingstabellen', 'Procenten', 'Rekenen met schaal'],
    'Hoeken en lijnen': ['Hoeken meten en tekenen', 'Hoeken berekenen', 'F-hoeken en Z-hoeken'],
    Grafieken: ['Assenstelsel en coördinaten', 'Grafieken aflezen', 'Grafieken tekenen'],
    Formules: ['Formules invullen', 'Gelijksoortige termen', 'Rekenvolgorde'],
  },
  2: {
    'Haakjes en negatieve getallen': [
      'Haakjes wegwerken',
      'Gelijksoortige termen',
      'Negatieve getallen',
    ],
    'Lineaire verbanden': [
      'Startgetal en hellingsgetal',
      'Lineaire formule opstellen',
      'Grafieken tekenen',
      'Snijpunt van twee lijnen',
    ],
    'Oppervlakte en inhoud': [
      'Oppervlakte berekenen',
      'Inhoud berekenen',
      'Eenheden omrekenen',
      'Uitslagen',
    ],
    Vergelijkingen: [
      'Lineaire vergelijkingen',
      'Vergelijkingen met haakjes',
      'Haakjes wegwerken',
      'Gelijksoortige termen',
    ],
    Pythagoras: ['Stelling van Pythagoras', 'Pythagoras in de ruimte', 'Wortels herleiden'],
    Statistiek: ['Diagrammen aflezen', 'Frequentietabellen', 'Gemiddelde, mediaan en modus'],
  },
  3: {
    'Machten en wortels': [
      'Rekenregels voor machten',
      'Wortels herleiden',
      'Wetenschappelijke notatie',
    ],
    'Kwadratische formules': [
      'Ontbinden in factoren',
      'Merkwaardige producten',
      'Kwadratische vergelijkingen',
      'Parabolen en hun top',
    ],
    Gelijkvormigheid: [
      'Gelijkvormige driehoeken',
      'Vergrotingsfactor',
      'Verhoudingstabellen',
      'Stelling van Pythagoras',
    ],
    Goniometrie: ['Tangens', 'Sinus en cosinus', 'Hoeken berekenen'],
    Ongelijkheden: [
      'Lineaire ongelijkheden',
      'Kwadratische ongelijkheden',
      'Ontbinden in factoren',
    ],
    'Exponentiële groei': ['Groeifactor en procent', 'Exponentiële formules', 'Procenten'],
  },
  HA: {
    'Formules en grafieken': [
      'Waarden berekenen met een formule',
      'Lineaire formule opstellen',
      'Grafieken aflezen en vergelijken',
      'Lineaire vergelijkingen en ongelijkheden',
    ],
    Statistiek: [
      'Centrummaten',
      'Spreidingsmaten',
      'Diagram of tabel kiezen en maken',
      'Steekproeven',
    ],
    'Procenten en indexcijfers': [
      'Rekenen met procenten',
      'Absoluut en relatief',
      'Verhoudingen, breuken en afronden',
      'Tabellen aflezen en vergelijken',
    ],
    Combinatoriek: [
      'Boom-, wegendiagram en rooster',
      'Permutaties en combinaties',
      'Telproblemen oplossen',
    ],
    'Exponentiële verbanden': [
      'Exponentiële groei herkennen',
      'Groeifactor en groeipercentage',
      'Halverings- en verdubbelingstijd',
      'Exponentiële formules en grafieken',
    ],
    'Groepen vergelijken': [
      'Groepen vergelijken',
      'Betrouwbaarheidsintervallen',
      'Samenhang tussen variabelen',
      'Steekproefomvang',
    ],
    Veranderingen: [
      'Stijgen, dalen en veranderingsgedrag',
      'Gemiddelde verandering',
      'Toenamediagrammen',
      'Helling in een punt',
    ],
    'Normale verdeling': [
      'Normale verdeling en vuistregels',
      'Vormen van verdelingen',
      'Centrum en spreiding interpreteren',
    ],
  },
  HB: {
    'Functies en grafieken': [
      'Lineaire functies',
      'Kwadratische functies en parabolen',
      'Transformaties van grafieken',
      'Machts- en wortelfuncties',
    ],
    'Vergelijkingen en ongelijkheden': [
      'Lineaire en kwadratische vergelijkingen',
      'Machts- en wortelvergelijkingen',
      'Snijpunten van twee grafieken',
      'Ongelijkheden',
    ],
    'Meetkunde met coördinaten': [
      'Vergelijking van een lijn',
      'Loodlijnen',
      'Vergelijking van een cirkel',
      'Afstand tussen punt, lijn en cirkel',
    ],
    Differentiëren: [
      'Afgeleide van machtsfuncties',
      'Som- en verschilregel',
      'Raaklijn aan een grafiek',
      'Stijgen en dalen met de afgeleide',
    ],
    'Exponentiële en logaritmische functies': [
      'Exponentiële functies',
      'Logaritmische functies',
      'Rekenregels voor machten en logaritmen',
      'Exponentiële en log. vergelijkingen',
    ],
    'Goniometrische functies': [
      'Graden, radialen en exacte waarden',
      'Sinusoïden tekenen',
      'Formule van een sinusoïde opstellen',
      'Goniometrische vergelijkingen',
    ],
    'Afgeleide functies': [
      'Kettingregel',
      'Hellinggrafieken',
      'Extremen met de afgeleide',
      'Optimaliseren',
    ],
    'Hoeken en afstanden': [
      'Sinus- en cosinusregel',
      'Hoek tussen twee lijnen',
      'Snijpunten van lijnen en cirkels',
      'Raaklijnen aan een cirkel',
    ],
  },
  VAC: {
    'Formules en verbanden': [
      ['Lineaire functies', 'Lineaire verbanden'],
      'Tabel, grafiek, formule en tekst',
      'Recht en omgekeerd evenredig',
      ['Formule opstellen bij een situatie', 'Verbanden combineren'],
    ],
    Statistiek: [
      'Tabellen en diagrammen',
      'Centrummaten',
      'Spreidingsmaten',
      'Onderzoeksvraag en onderzoeksplan',
    ],
    Combinatoriek: [
      'Boom-, wegendiagram en rooster',
      'Permutaties en combinaties',
      'Telproblemen oplossen',
    ],
    Rijen: [
      'Directe formule van een rij',
      'Recursieve formule van een rij',
      ['Rekenkundige en meetkundige rijen', 'Trends beschrijven'],
    ],
    'Exponentiële groei': [
      ['Exponentiële functies', 'Exponentiële verbanden'],
      ['Verhoudingen, procenten en breuken', 'Groeifactor en groeipercentage'],
      ['Interpoleren en extrapoleren', 'Halverings- en verdubbelingstijd'],
    ],
    Kansverdelingen: [
      'Kansen met een diagram',
      'Kansregels',
      'Binomiale verdeling',
      'Verwachtingswaarde en standaardafwijking',
    ],
    Veranderingen: [
      'Stijgen, dalen en veranderingsgedrag',
      'Gemiddelde verandering',
      'Helling in een punt',
    ],
    Logaritmen: [
      ['Logaritmische functies', 'Logaritmische verbanden'],
      'Logaritmische schaalverdeling',
      ['Rekenregels voor logaritmen', 'Variabele vrijmaken'],
    ],
    'Normale verdeling': [
      'Normale verdeling',
      'Verwachtingswaarde en standaardafwijking',
      'Spreidingsmaten',
    ],
    'Kansen en steekproeven': [
      'Kansen met combinatoriek',
      'Simuleren van kansen',
      ['Van steekproef naar populatie', 'Onderzoeksvraag en onderzoeksplan'],
    ],
    'Formules herleiden': [
      ['Formules herleiden', 'Variabele vrijmaken'],
      'Rekenregels voor machten en wortels',
      'Haakjes wegwerken en herleiden',
      'Vergelijkingen en ongelijkheden',
    ],
    Examentraining: [
      ['Functies combineren', 'Verbanden combineren'],
      ['Sinusfuncties', 'Periodieke verschijnselen'],
      ['Exponentiële functies', 'Exponentiële verbanden'],
    ],
  },
  VB: {
    Functies: [
      'Lineaire functies',
      'Kwadratische functies en parabolen',
      'Transformaties van grafieken',
      'Eigenschappen van functies en grafieken',
    ],
    Differentiëren: [
      'Afgeleide van standaardfuncties',
      'Som-, product- en quotiëntregel',
      'Raaklijn aan een grafiek',
      'Stijgen en dalen met de afgeleide',
    ],
    Goniometrie: [
      'Goniometrie in rechthoekige driehoeken',
      'Sinus- en cosinusregel',
      'Graden, radialen en exacte waarden',
      'Goniometrische functies',
    ],
    Vergelijkingen: [
      'Lineaire en kwadratische vergelijkingen',
      'Machts- en wortelvergelijkingen',
      'Stelsels van lineaire vergelijkingen',
      'Ongelijkheden',
    ],
    'Exponentiële en logaritmische functies': [
      'Exponentiële functies',
      'Logaritmische functies',
      'Rekenregels voor machten en logaritmen',
      'Exponentiële en log. vergelijkingen',
    ],
    Kettingregel: [
      'Kettingregel',
      'Samengestelde functies',
      'Afgeleide van e-machten en logaritmen',
      'Extremen met de afgeleide',
    ],
    Integreren: [
      'Primitieve functies',
      'Integralen exact berekenen',
      'Integralen benaderen met de GR',
      'Oppervlakte van een vlakdeel',
    ],
    Meetkunde: [
      'Vergelijking van een lijn',
      'Vergelijking van een cirkel',
      'Hoek tussen twee lijnen',
      'Raaklijnen aan een cirkel',
    ],
    'Primitiveren en oppervlakte': [
      'Primitieve functies',
      'Oppervlakte van een vlakdeel',
      'Inhoud van omwentelingslichamen',
      'Betekenis van een integraal',
    ],
    'Goniometrische formules': [
      'Goniometrische formules',
      'Goniometrische vergelijkingen',
      'Formule van een sinusoïde opstellen',
      'Harmonische trillingen',
    ],
    Bewegingsvergelijkingen: [
      'Parametervoorstellingen',
      'Rekenen met vectoren',
      'Baan van een bewegend punt',
      'Snelheid en versnelling langs een baan',
    ],
    Examentraining: [
      'Limieten en perforaties',
      'Formule van de inverse functie',
      'Optimaliseren',
      'Meetkundige problemen met algebra',
    ],
  },
  VD: {
    'Bewijzen in de meetkunde': ['Meetkundig bewijzen', 'Algebraïsch bewijzen'],
    'Complexe getallen': [
      'Rekenen met complexe getallen',
      'Argument en absolute waarde',
      'Complexe getallen en meetkunde',
    ],
    Kansrekening: [
      'Kansmodellen',
      'Som-, complement- en productregel',
      'Onafhankelijke gebeurtenissen',
      'Voorwaardelijke kansen',
    ],
    Toevalsvariabelen: [
      'Verwachtingswaarde en variantie',
      'Rekenregels voor toevalsvariabelen',
      'Binomiale verdeling',
    ],
    Differentiaalvergelijkingen: [
      'Differentiaalvergelijkingen',
      'Eigenschappen van oplossingen',
      'Differentiaalvergelijking exact oplossen',
    ],
    'Rijen en webgrafieken': [
      'Recurrente betrekkingen',
      'Webgrafieken',
      'Stationair, convergent en divergent',
    ],
    'Vectoren in de ruimte': [
      'Rekenen met coördinaten',
      'Afstanden en hoeken in de ruimte',
      'Inproduct',
      'Uitproduct en normaalvector',
    ],
    Kegelsneden: ['Parabool, ellips en hyperbool', 'Eigenschappen van kegelsneden bewijzen'],
    'Statistiek en toetsen': [
      'Hypothesen opstellen',
      'Eenzijdig en tweezijdig toetsen',
      'Toetsen met de binomiale verdeling',
      'Toetsen met de normale verdeling',
    ],
    'Complexe functies': [
      'Stelling van De Moivre',
      'Formule van Euler',
      'Argument en absolute waarde',
    ],
    'Dynamische systemen': [
      'Modelleren met dynamische systemen',
      'Recurrente betrekkingen',
      'Eigenschappen van oplossingen',
    ],
    'Wiskundige modellen': [
      'Correlatie en regressie',
      'Normale verdeling',
      'Modelleren met dynamische systemen',
    ],
  },
};

const lijstenVan = (vakken, schoolsoorten) =>
  LIJSTEN.filter(
    (l) => vakken.includes(l.vak) && SOORTEN[l.soort].some((s) => schoolsoorten.includes(s)),
  );
const naamIn = (l, entry) => (Array.isArray(entry) ? entry[l.vak === '1026' ? 1 : 0] : entry);
const zoek = (l, entry) => l.onderwerpen.find((o) => o.naam === naamIn(l, entry));

/** The ids of one entry in all these lists: a link names the id of each list that has it. */
const idsVan = (lijsten, entry) => lijsten.flatMap((l) => zoek(l, entry)?.id ?? []);

/** Entries of a toets that its lists have; a name that no list has is a mistake here. */
function entriesVan(key, topic, lijsten) {
  const entries = TOETS_ONDERWERPEN[key][topic];
  if (!entries) throw new Error(`no onderwerpen for ${key} ${topic}`);
  for (const e of entries)
    if (!LIJSTEN.some((l) => zoek(l, e))) throw new Error(`${topic}: unknown onderwerp ${e}`);
  return entries.filter((e) => idsVan(lijsten, e).length);
}

/** How hard an onderwerp is for the students (logit): about as hard in every year, not random. */
const moeilijk = (entry) => (hash(String(entry)).readUInt16BE(0) / 65535 - 0.5) * 1.7;

/**
 * Links the questions of a toets: each to one onderwerp in the order of the toets, some to two.
 * An onderwerp also makes its questions harder or easier; over the whole toets that evens out.
 */
export function linkQuestions(questions, { key, topic, vakken, schoolsoorten, seed }) {
  const lijsten = lijstenVan(vakken, schoolsoorten);
  const entries = entriesVan(key, topic, lijsten);
  const r = prng(hash(seed).readUInt32BE(0));
  const per = questions.map((_, i) => {
    const at = Math.floor((i * entries.length) / questions.length);
    const also = r.chance(0.25) ? [(at + 1) % entries.length] : [];
    return [at, ...also].map((k) => entries[k]);
  });
  const shift = per.map((es) => es.reduce((a, e) => a + moeilijk(e), 0) / es.length);
  const punten = questions.reduce((a, q) => a + q.max_points, 0);
  const mean = questions.reduce((a, q, i) => a + q.max_points * shift[i], 0) / punten;
  return questions.map((q, i) => ({
    ...q,
    diff: q.diff + shift[i] - mean,
    onderwerpen: per[i].flatMap((e) => idsVan(lijsten, e)),
  }));
}

/** The ids of an opdracht's onderwerpen, by name, in every list of its vakken. */
export function opdrachtOnderwerpen(vakken, namen) {
  const lijsten = lijstenVan(vakken, [...HAVO, ...VWO]);
  return namen.flatMap((n) => {
    const ids = idsVan(lijsten, n);
    if (!ids.length) throw new Error(`opdracht: unknown onderwerp ${n}`);
    return ids;
  });
}

// ── The leerlijnen: a hoofdstuk per toets ───────────────────────────────────────────────────────

/** The periodes a year is divided into: the toetsen are in these three. */
export const PERIODES = 3;
export const periodeOnderbouw = (k) => 1 + Math.floor(k / 2);
export const periodeBovenbouw = (k) => [1, 1, 2, 3][k];

const TRACK = {
  '1024_havo': 'HA',
  '1025_havo': 'HB',
  '1024_vwo': 'VAC',
  '1026_vwo': 'VAC',
  '1025_vwo': 'VB',
  '1027_vwo': 'VD',
};
/** The whole domeinen of the last hoofdstuk before the examen. */
const EXAMENTRAINING = {
  '1024_havo': ['B', 'C'],
  '1025_havo': ['B', 'C'],
  '1024_vwo': ['B', 'C', 'D'],
  '1026_vwo': ['B', 'C'],
  '1025_vwo': ['B', 'C', 'D'],
};
/** Of wiskunde C only, so not in a toets with A: a whole domein, over two periodes. */
const ALLEEN_C = [
  ['4', 'H5 Vorm en ruimte', 'G'],
  ['5', 'H5 Logisch redeneren', 'F'],
];
/** Not planned yet, so that "Nog niet ingepland" has something to choose from. */
const NIET_INGEPLAND = /ICT|Interpoleren|Kruistabel|software|Gulden snede/;

function hoofdstukkenVan(l) {
  const lid = `${l.vak}_${l.soort}`;
  const track = TRACK[lid];
  const out = [];
  for (const [jl, topics] of Object.entries(track ? BOVENBOUW_TOPICS[track] : ONDERBOUW_TOPICS))
    topics.slice(0, track ? 4 : 6).forEach((topic, k) => {
      if (topic === 'Examentraining') return;
      const items = entriesVan(track ?? jl, topic, [l]).map((e) => zoek(l, e).id);
      out.push({
        id: idOf('hs', `${lid} ${jl} ${topic}`),
        naam: `H${k + 1} ${topic}`,
        jaarlaag: jl,
        periodes: [track ? periodeBovenbouw(k) : periodeOnderbouw(k)],
        items: [...new Set(items)],
      });
    });
  // What no toets has goes with the hoofdstuk of its subdomein, else of its domein.
  const domeinen = l.programma ? programmaVan(l.programma).domeinen : l.domeinen;
  const domeinVan = (id) =>
    domeinen.find((d) => d.id === id || d.subdomeinen?.some((s) => s.id === id));
  const plek = new Map(l.onderwerpen.map((o) => [o.id, o.onder]));
  const gepland = new Set(out.flatMap((h) => h.items));
  for (const o of l.onderwerpen) {
    if (gepland.has(o.id) || NIET_INGEPLAND.test(o.naam)) continue;
    const near = (test) =>
      out
        .filter((h) => h.items.some((x) => test(plek.get(x))))
        .reduce((a, b) => (a && a.items.length <= b.items.length ? a : b), null);
    const h =
      near((x) => x === o.onder) ?? near((x) => domeinVan(x).id === domeinVan(o.onder).id) ?? null;
    h?.items.push(o.id);
  }
  // A subdomein that is all there stands as one item, as the page stores it.
  for (const h of out)
    for (const d of domeinen)
      for (const s of d.subdomeinen?.length ? d.subdomeinen : [d]) {
        const delen = l.onderwerpen.filter((o) => o.onder === s.id).map((o) => o.id);
        if (delen.length < 2 || !delen.every((x) => h.items.includes(x))) continue;
        const at = Math.min(...delen.map((x) => h.items.indexOf(x)));
        h.items[at] = s.id;
        h.items = h.items.filter((x) => !delen.includes(x));
      }
  if (l.vak === '1026')
    for (const [jaarlaag, naam, code] of ALLEEN_C)
      out.push({
        id: idOf('hs', `${lid} ${naam}`),
        naam,
        jaarlaag,
        periodes: [2, 3],
        items: [codeId(l.programma, code)],
      });
  if (EXAMENTRAINING[lid])
    out.push({
      id: idOf('hs', `${lid} Examentraining`),
      naam: 'Examentraining',
      jaarlaag: l.soort === 'havo' ? '5' : '6',
      periodes: [PERIODES],
      items: EXAMENTRAINING[lid].map((c) => codeId(l.programma, c)),
    });
  return out;
}

/** Writes the files of `eindtermen/` and `leerlijn/`. */
export function writeOnderwerpen(root, by) {
  LIJSTEN.forEach((l, i) => {
    const id = `${l.vak}_${l.soort}`;
    const kop = { vak: l.vak, schoolsoorten: SOORTEN[l.soort] };
    const _meta = meta(T0 + i * 1_800_000, by);
    writeJson(root, `eindtermen/${id}.json`, {
      id,
      ...kop,
      domeinen: l.domeinen,
      onderwerpen: l.onderwerpen,
      _meta,
    });
    const plan = `${id}_${l.programma ?? 'eigen'}`;
    writeJson(root, `leerlijn/${plan}.json`, {
      id: plan,
      ...kop,
      programma: l.programma,
      hoofdstukken: hoofdstukkenVan(l),
      _meta,
    });
  });
}
