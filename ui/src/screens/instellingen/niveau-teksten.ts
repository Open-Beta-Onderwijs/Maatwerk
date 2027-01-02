// SPDX-License-Identifier: AGPL-3.0-or-later

// The three cards with the texts of a taxonomie on Instellingen › Taxonomieën (board 166): uitleg,
// leeradvies per scoregroep and grenswaarden of one jaarlaag. What is typed goes straight into
// `data`, so nothing changes that the user did not touch.

import { GRADE_BAR } from '../../domain/grade-colors';
import type { TaxonomieMetNiveaus } from '../../domain/grades';
import {
  adviesNiveaus,
  SCOREGROEPEN,
  STANDAARD,
  STANDAARD_GRENZEN,
  type AdviesData,
  type Scoregroep,
} from '../../domain/niveau-teksten';
import { niveausVan } from '../../domain/taxonomie';
import { toast } from '../../shell/toast';
import { h } from '../../utils/dom';
import { cardButton, settingsCard } from './card';

type Blok = 'uitleg' | 'leeradvies' | 'grenswaarden';

const BLOK_NAAM: Record<Blok, string> = {
  uitleg: 'Uitleg',
  leeradvies: 'Leeradvies',
  grenswaarden: 'Grenswaarden',
};
const GROEP_NAAM: Record<Scoregroep, string> = {
  laag: 'Lage score',
  midden: 'Middelmatig',
  hoog: 'Hoge score',
};
const GRENS = {
  laag_midden: 'middelmatig vanaf',
  midden_hoog: 'hoog vanaf',
} as const;

export interface TekstenOpties {
  taxonomie: TaxonomieMetNiveaus;
  data: AdviesData;
  /** The other jaarlagen of the vak, for "Kopiëren naar…". */
  andere: readonly { jaar: string; data: AdviesData }[];
  /** A change that fires no `input` event (a button). */
  gewijzigd: () => void;
}

export function tekstKaarten(o: TekstenOpties): HTMLElement[] {
  const { taxonomie, data } = o;
  const naam = (letter: string) =>
    niveausVan(taxonomie).find((n) => n.letter === letter)?.naam ?? letter;
  const niveau = (letter: string) =>
    h('span', { class: 'tax-niveau' }, h('b', {}, letter), h('span', {}, naam(letter)));

  /** "Standaardtekst invullen" fills the empty fields only. */
  const invullen = (blok: Blok, velden: { leeg(): boolean; vul(): void }[]) => {
    const knop = cardButton('Standaardtekst invullen');
    knop.dataset.fill = blok;
    knop.addEventListener('click', () => {
      const lege = velden.filter((v) => v.leeg());
      if (!lege.length) return toast('Alle velden zijn al ingevuld.', 'info');
      for (const v of lege) v.vul();
      o.gewijzigd();
    });
    return knop;
  };

  const tekstveld = (
    label: string,
    standaard: string,
    attr: Record<string, string>,
    waar: Record<string, string>,
    sleutel: string,
  ) => {
    const veld = h('textarea', {
      class: 'tax-tekst',
      'aria-label': label,
      placeholder: `Bijvoorbeeld: ${standaard}`,
      ...attr,
    });
    veld.value = waar[sleutel] ?? '';
    veld.addEventListener('input', () => (waar[sleutel] = veld.value));
    return {
      veld,
      leeg: () => !veld.value.trim(),
      vul: () => (veld.value = waar[sleutel] = standaard),
    };
  };

  const uitleg = niveausVan(taxonomie).map(({ letter }) => ({
    letter,
    ...tekstveld(
      `Uitleg ${naam(letter)}`,
      STANDAARD[taxonomie][letter]!.uitleg,
      { rows: '1', 'data-uitleg': letter },
      data.uitleg,
      letter,
    ),
  }));
  const uitlegKaart = settingsCard({
    title: 'Uitleg van de niveaus',
    line: 'Staat op het leerlingrapport en de toetsanalyseformulieren.',
    actions: [invullen('uitleg', uitleg), kopieer(o, 'uitleg')],
  });
  uitlegKaart.body.append(
    ...uitleg.map((u) => h('div', { class: 'tax-rij' }, niveau(u.letter), u.veld)),
  );

  const advies = adviesNiveaus(taxonomie).map((letter) => ({
    letter,
    velden: SCOREGROEPEN.map((groep) =>
      tekstveld(
        `Leeradvies ${naam(letter)}, ${GROEP_NAAM[groep].toLowerCase()}`,
        STANDAARD[taxonomie][letter]![groep] ?? '',
        { rows: '5', 'data-adv': `${letter}-${groep}` },
        data.leeradvies[letter]!,
        groep,
      ),
    ),
  }));
  const adviesKaart = settingsCard({
    title: 'Leeradvies per scoregroep',
    line: 'Tekst bij een lage, middelmatige en hoge score. Het hoogste niveau heeft geen leeradvies.',
    actions: [
      invullen(
        'leeradvies',
        advies.flatMap((a) => a.velden),
      ),
      kopieer(o, 'leeradvies'),
    ],
  });
  adviesKaart.body.append(
    h(
      'div',
      { class: 'tax-rij tax-rij--advies tax-rij--kop' },
      h('span'),
      ...SCOREGROEPEN.map((g) => h('b', {}, GROEP_NAAM[g])),
    ),
    ...advies.map((a) =>
      h(
        'div',
        { class: 'tax-rij tax-rij--advies' },
        niveau(a.letter),
        ...a.velden.map((v) => v.veld),
      ),
    ),
  );

  const grenzen = adviesNiveaus(taxonomie).map((letter) => ({
    letter,
    ...schuif(letter, naam(letter), data),
  }));
  const herstel = cardButton('Standaardwaarden herstellen');
  herstel.dataset.grensReset = '';
  herstel.addEventListener('click', () => {
    for (const g of grenzen) g.herstel();
    o.gewijzigd();
  });
  const grensKaart = settingsCard({
    title: 'Grenswaarden',
    line: 'Vanaf welk percentage een score middelmatig of hoog is, per niveau.',
    actions: [herstel, kopieer(o, 'grenswaarden')],
  });
  grensKaart.body.append(
    h(
      'div',
      { class: 'tax-grenzen' },
      ...grenzen.map((g) =>
        h('div', { class: 'tax-rij tax-rij--grens' }, niveau(g.letter), g.balk, g.tekst),
      ),
    ),
  );
  return [uitlegKaart.card, adviesKaart.card, grensKaart.card];
}

/** The two limits of a level on one bar: red, yellow and green. */
function schuif(letter: string, naam: string, data: AdviesData) {
  const g = data.grenswaarden[letter]!;
  const tekst = h('span', { class: 'tax-grens__tekst', 'data-slider-labels': letter });
  const baan = h('div', { class: 'tax-grens__baan' });
  const toon = () => {
    const [lo, hi] = [g.laag_midden, g.midden_hoog].sort((a, b) => a - b) as [number, number];
    baan.style.background = `linear-gradient(to right,
      ${GRADE_BAR.fail} 0 ${lo}%, ${GRADE_BAR.passLow} ${lo}% ${hi}%, ${GRADE_BAR.passHigh} ${hi}% 100%)`;
    tekst.textContent = `${lo}% · ${hi}%`;
  };
  const knoppen = (['laag_midden', 'midden_hoog'] as const).map((k) => {
    const knop = h('input', {
      type: 'range',
      min: 0,
      max: 100,
      step: 5,
      'aria-label': `${naam}, ${GRENS[k]}`,
      'data-slider': `${letter}-${k === 'laag_midden' ? 'low' : 'high'}`,
    });
    knop.value = String(g[k]);
    knop.addEventListener('input', () => {
      g[k] = Number(knop.value);
      toon();
    });
    return { k, knop };
  });
  toon();
  return {
    balk: h('div', { class: 'tax-grens' }, baan, ...knoppen.map((x) => x.knop)),
    tekst,
    herstel() {
      for (const { k, knop } of knoppen) {
        g[k] = STANDAARD_GRENZEN[k];
        knop.value = String(g[k]);
      }
      toon();
    },
  };
}

/** "Kopiëren naar…": the block to other jaarlagen of the same vak and taxonomie. */
function kopieer(o: TekstenOpties, blok: Blok): HTMLElement {
  const open = cardButton('Kopiëren naar…');
  open.dataset.copyOpen = blok;
  open.setAttribute('aria-expanded', 'false');
  const doelen = o.andere.map(({ jaar, data }) => {
    const knop = h(
      'button',
      { type: 'button', class: 'tog-btn', 'data-copy-tab': jaar, 'aria-pressed': 'false' },
      jaar,
    );
    knop.addEventListener('click', () => {
      const aan = knop.classList.toggle('selected');
      knop.setAttribute('aria-pressed', String(aan));
    });
    return { knop, data };
  });
  const ga = cardButton('Kopiëren', 'btn btn--primary btn--sm');
  ga.dataset.copyConfirm = blok;
  const venster = h(
    'div',
    { class: 'tax-kopie__venster hidden', role: 'group', 'aria-label': 'Kopiëren naar jaarlaag' },
    h('div', { class: 'tax-kopie__jaren' }, ...doelen.map((d) => d.knop)),
    ga,
  );
  const wrap = h('div', { class: 'tax-kopie' }, open, venster);
  const toon = (aan: boolean) => {
    venster.classList.toggle('hidden', !aan);
    open.setAttribute('aria-expanded', String(aan));
  };
  open.disabled = !doelen.length;
  open.addEventListener('click', () => toon(venster.classList.contains('hidden')));
  // A click or the focus elsewhere closes it, and Escape.
  wrap.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && !wrap.contains(e.relatedTarget)) toon(false);
  });
  wrap.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || venster.classList.contains('hidden')) return;
    e.stopPropagation();
    toon(false);
    open.focus();
  });
  ga.addEventListener('click', () => {
    const gekozen = doelen.filter((d) => d.knop.classList.contains('selected'));
    for (const d of gekozen) {
      if (blok === 'uitleg') d.data.uitleg = structuredClone(o.data.uitleg);
      else if (blok === 'leeradvies') d.data.leeradvies = structuredClone(o.data.leeradvies);
      else d.data.grenswaarden = structuredClone(o.data.grenswaarden);
      d.knop.classList.remove('selected');
      d.knop.setAttribute('aria-pressed', 'false');
    }
    toon(false);
    open.focus();
    if (!gekozen.length) return;
    o.gewijzigd();
    toast(
      `${BLOK_NAAM[blok]} gekopieerd naar ${gekozen.length === 1 ? '1 jaarlaag' : `${gekozen.length} jaarlagen`}.`,
      'success',
    );
  });
  return wrap;
}
