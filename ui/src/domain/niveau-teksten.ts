// SPDX-License-Identifier: AGPL-3.0-or-later

// The texts per level of a taxonomie that a student reads on the rapport: uitleg, leeradvies and the
// limits of a low and a high score, per vak and jaarlaag (`templates/<taxonomie>/`, M3 decision 69,
// M6 decisions 55 and 64). Instellingen › Taxonomieën edits them.

import type { TaxonomieMetNiveaus } from './grades';
import { niveausVan } from './taxonomie';

export type Scoregroep = 'laag' | 'midden' | 'hoog';
export const SCOREGROEPEN: readonly Scoregroep[] = ['laag', 'midden', 'hoog'];

export interface Grenzen {
  laag_midden: number;
  midden_hoog: number;
}

/** One file of `templates/rtti/`, `obit/` or `bloom/`: its keys are the letters of the levels. */
export interface AdviesData {
  uitleg: Record<string, string>;
  leeradvies: Record<string, Record<Scoregroep, string>>;
  grenswaarden: Record<string, Grenzen>;
}

/** The default texts (board 166): "Standaardtekst invullen", and OBIT and Bloom without a file. */
export const STANDAARD: Readonly<
  Record<
    TaxonomieMetNiveaus,
    Record<string, { uitleg: string } & Partial<Record<Scoregroep, string>>>
  >
> = {
  rtti: {
    R: {
      uitleg:
        'Vragen die je kunt beantwoorden door de tekst in het boek en de aantekeningen te leren.',
      laag: 'Je hebt veel punten laten liggen op Reproductie. Maak tijdens de les nauwkeurigere aantekeningen en leer deze goed voor de volgende toets. Neem ook het boek nog een keer extra door. Zet hem op!',
      midden:
        "Je laat nog wat punten liggen op Reproductie. Leer voor de volgende toets goed de aantekeningen en neem het boek nog eens door. Let's go!",
      hoog: 'Je hebt goed gescoord op Reproductie! Ga zo door met de aantekeningen en het bestuderen van de tekst!',
    },
    T1: {
      uitleg: 'Vragen die erg lijken op de huiswerkopgaven, bijvoorbeeld met andere getallen.',
      laag: 'Je hebt veel punten laten liggen op Training. Zorg dat je het huiswerk bijhoudt en oefen de standaardopgaven goed. Je kunt het!',
      midden:
        'Je laat nog wat punten liggen op Training. Maak de oefenopgaven zorgvuldig en controleer je antwoorden. Tandje erbij!',
      hoog: 'Je hebt goed gescoord op Training! Lekker blijven oefenen!',
    },
    T2: {
      uitleg: 'Vragen waarbij je iets dat je hebt geleerd in een nieuwe situatie gebruikt.',
      laag: 'Je hebt veel punten laten liggen op Transfer. Maak extra oefenopgaven en probeer de stof vanuit verschillende invalshoeken te bekijken. Ga ervoor!',
      midden:
        'Je laat nog wat punten liggen op Transfer. Oefen met gevarieerde opgaven om de stof echt eigen te maken. Ga ervoor!',
      hoog: 'Je hebt goed gescoord op Transfer! Lekker bezig en scherp blijven!',
    },
    I: {
      uitleg: 'Lastige vragen in een nieuwe situatie, waarbij je zelf een aanpak bedenkt.',
    },
  },
  obit: {
    O: {
      uitleg: 'Vragen naar iets dat je hebt geleerd, zoals een begrip, een feit of een formule.',
      laag: 'Je hebt veel punten laten liggen op Onthouden. Leer de begrippen en formules goed, en laat je overhoren. Zet hem op!',
      midden:
        'Je laat nog wat punten liggen op Onthouden. Herhaal de begrippen kort, op meer dagen achter elkaar. Nog een klein zetje!',
      hoog: 'Je hebt goed gescoord op Onthouden! Houd de begrippen en formules bij. Lekker bezig!',
    },
    B: {
      uitleg: 'Vragen waarbij je iets in eigen woorden uitlegt, of een geoefende berekening maakt.',
      laag: 'Je hebt veel punten laten liggen op Begrijpen. Leg de stof hardop uit aan iemand anders en maak de standaardopgaven opnieuw. Je kunt het!',
      midden:
        'Je laat nog wat punten liggen op Begrijpen. Controleer bij elke opgave of je de stappen kunt uitleggen. Tandje erbij!',
      hoog: 'Je hebt goed gescoord op Begrijpen! Je kunt de stof goed uitleggen. Ga zo door!',
    },
    I: {
      uitleg: 'Vragen waarbij je verschillende stukken kennis in een paar stappen verbindt.',
      laag: 'Je hebt veel punten laten liggen op Integreren. Maak een schema van hoe de onderwerpen samenhangen en oefen met gemengde opgaven. Een beetje aanpoten!',
      midden:
        'Je laat nog wat punten liggen op Integreren. Schrijf bij gemengde opgaven eerst op welke kennis je nodig hebt. Je bent er bijna!',
      hoog: 'Je hebt goed gescoord op Integreren! Probeer ook eens opgaven in een nieuwe situatie. Knap gedaan!',
    },
    T: {
      uitleg: 'Vragen in een nieuwe situatie die je nog niet hebt geoefend.',
    },
  },
  bloom: {
    O: {
      uitleg: 'Vragen naar iets dat je hebt geleerd, zoals een begrip, een feit of een formule.',
      laag: 'Je hebt veel punten laten liggen op Onthouden. Leer de begrippen en formules goed, en laat je overhoren. Zet hem op!',
      midden:
        'Je laat nog wat punten liggen op Onthouden. Herhaal de begrippen kort, op meer dagen achter elkaar. Nog een klein zetje!',
      hoog: 'Je hebt goed gescoord op Onthouden! Houd de begrippen en formules bij. Lekker bezig!',
    },
    B: {
      uitleg: 'Vragen waarbij je iets uitlegt, samenvat of vergelijkt.',
      laag: 'Je hebt veel punten laten liggen op Begrijpen. Vat elke paragraaf in eigen woorden samen. Een beetje aanpoten!',
      midden:
        'Je laat nog wat punten liggen op Begrijpen. Leg de stof hardop uit en kijk waar je vastloopt. Kom op, je kunt het!',
      hoog: 'Je hebt goed gescoord op Begrijpen! Je kunt de stof goed uitleggen. Ga zo door!',
    },
    T: {
      uitleg: 'Vragen waarbij je een geleerde methode uitvoert, zoals een berekening.',
      laag: 'Je hebt veel punten laten liggen op Toepassen. Maak de oefenopgaven opnieuw en schrijf elke stap op. Oefening baart kunst!',
      midden:
        'Je laat nog wat punten liggen op Toepassen. Controleer je antwoorden en zoek uit waar het misging. Tandje erbij!',
      hoog: 'Je hebt goed gescoord op Toepassen! Je beheerst de methodes. Lekker blijven oefenen!',
    },
    A: {
      uitleg: 'Vragen waarbij je een situatie uit elkaar haalt en verbanden zoekt.',
      laag: 'Je hebt veel punten laten liggen op Analyseren. Schrijf bij een opgave eerst op wat je weet en wat er gevraagd wordt, en maak een schets. Stap voor stap kom je er!',
      midden:
        'Je laat nog wat punten liggen op Analyseren. Oefen met opgaven die uit meer stappen bestaan. Je bent op de goede weg!',
      hoog: 'Je hebt goed gescoord op Analyseren! Je ziet goed hoe dingen samenhangen. Knap gedaan!',
    },
    E: {
      uitleg: 'Vragen waarbij je met argumenten iets beoordeelt.',
      laag: 'Je hebt veel punten laten liggen op Evalueren. Noem bij elk oordeel een reden uit de stof. Niet opgeven!',
      midden:
        'Je laat nog wat punten liggen op Evalueren. Kijk of je redenen echt bij de vraag passen. Nog een klein zetje!',
      hoog: 'Je hebt goed gescoord op Evalueren! Je onderbouwt je oordeel goed. Petje af!',
    },
    C: {
      uitleg: 'Vragen waarbij je zelf iets ontwerpt of bedenkt.',
    },
  },
};

export const STANDAARD_GRENZEN: Readonly<Grenzen> = { laag_midden: 40, midden_hoog: 70 };

const letters = (t: TaxonomieMetNiveaus) => niveausVan(t).map((n) => n.letter);

/** The levels with a leeradvies: all but the highest (M6 decision 55). */
export const adviesNiveaus = (t: TaxonomieMetNiveaus): string[] => letters(t).slice(0, -1);

/** What a file has: RTTI also an (empty) leeradvies for I, as every version wrote it. */
const adviesVelden = (t: TaxonomieMetNiveaus) => (t === 'rtti' ? letters(t) : adviesNiveaus(t));

const maak = (
  t: TaxonomieMetNiveaus,
  tekst: (letter: string, veld: 'uitleg' | Scoregroep) => string,
): AdviesData => {
  const per = <T>(ls: string[], f: (letter: string) => T) =>
    Object.fromEntries(ls.map((l) => [l, f(l)]));
  return {
    uitleg: per(letters(t), (l) => tekst(l, 'uitleg')),
    leeradvies: per(adviesVelden(t), (l) => ({
      laag: tekst(l, 'laag'),
      midden: tekst(l, 'midden'),
      hoog: tekst(l, 'hoog'),
    })),
    grenswaarden: per(adviesVelden(t), () => ({ ...STANDAARD_GRENZEN })),
  };
};

export const legeTeksten = (t: TaxonomieMetNiveaus): AdviesData => maak(t, () => '');

/**
 * The texts of a vak and jaarlaag without a file: the defaults. RTTI has none, as before 1.6, so the
 * rapport of a school that never wrote any stays the same.
 */
export const zonderBestand = (t: TaxonomieMetNiveaus): AdviesData =>
  t === 'rtti' ? legeTeksten(t) : maak(t, (l, veld) => STANDAARD[t][l]![veld] ?? '');

/** Path of a file: per taxonomie, vak key and jaarlaag. */
export const tekstenPad = (
  t: TaxonomieMetNiveaus,
  vak: string | undefined,
  jaar: string | number | undefined,
): string => `templates/${t}/${vak}_${jaar}.json`;

/**
 * A stored file as the page edits it: every level present, the limits whole numbers from 0 to 100
 * (review 45 m3); a value that is not a number shows the default.
 */
export function heleTeksten(t: TaxonomieMetNiveaus, data: Partial<AdviesData> | null): AdviesData {
  if (!data || typeof data !== 'object') return zonderBestand(t);
  const leeg = legeTeksten(t);
  const out: AdviesData = {
    ...data,
    uitleg: { ...leeg.uitleg, ...data.uitleg },
    leeradvies: { ...data.leeradvies },
    grenswaarden: { ...data.grenswaarden },
  };
  for (const l of letters(t)) out.uitleg[l] = String(out.uitleg[l] ?? '');
  const grens = (v: unknown, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : d;
  };
  for (const l of adviesVelden(t)) {
    out.leeradvies[l] = { ...leeg.leeradvies[l]!, ...data.leeradvies?.[l] };
    const g = data.grenswaarden?.[l];
    out.grenswaarden[l] = {
      ...g,
      laag_midden: grens(g?.laag_midden, STANDAARD_GRENZEN.laag_midden),
      midden_hoog: grens(g?.midden_hoog, STANDAARD_GRENZEN.midden_hoog),
    };
  }
  return out;
}
