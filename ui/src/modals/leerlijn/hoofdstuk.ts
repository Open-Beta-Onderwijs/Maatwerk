// SPDX-License-Identifier: AGPL-3.0-or-later

// "Nieuw hoofdstuk" and "Hoofdstuk bewerken" (board 142): the name, the klas, one or two periodes
// and the onderwerpen. Ticking a domein or subdomein ticks all that is in it; the user unticks what
// is done elsewhere (user, 2026-12-26). While all is ticked the (sub)domein itself is stored, so a
// new onderwerp belongs to the hoofdstuk too, and the window says so.

import { openDialog, type Dialog } from '../../components/dialog';
import type { Hoofdstuk, Leerlijn } from '../../domain/eindtermen';
import { bewaarHoofdstuk, kiesPeriode } from '../../domain/leerlijn';
import {
  keuzeVerschil,
  vinkjes,
  vinkjesVan,
  type KeuzeBlad,
  type KeuzeDomein,
} from '../../domain/leerlijn-items';
import { periodeKeuzes } from '../../domain/periodes';
import { formRow } from '../../screens/instellingen/card';
import { h } from '../../utils/dom';
import { aantal, probleemVan } from '../eindtermen/pagina';
import { jaarlagen, plekKort, type LeerlijnPagina } from './pagina';

export interface HoofdstukVenster {
  /** Null: a new one. */
  hs: Hoofdstuk | null;
  /** Where a new one starts. */
  plek?: { jaarlaag: string; periode: number };
  /** The (sub)domein to open and go to. */
  bij?: string;
}

const NBSP = String.fromCharCode(160);
const zonder = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function openHoofdstuk(p: LeerlijnPagina, { hs, plek, bij }: HoofdstukVenster): void {
  const los = !!hs && hs.naam === undefined;
  const items = hs?.items ?? [];
  // The tree that the ticks stand for: after a refused save the page has a newer one.
  const { boom } = p;
  const aan = vinkjes(boom, items);
  const eerst = new Set(aan);
  const klassen = jaarlagen(p);
  let periodes = hs?.periodes ?? [plek?.periode ?? 1];

  const naam = h('input', {
    type: 'text',
    id: 'll-naam',
    value: hs?.naam ?? '',
    autocomplete: 'off',
    autofocus: bij === undefined,
  });
  const klas = h('select', { id: 'll-klas' }, ...klassen.map((j) => h('option', { value: j }, j)));
  klas.value = hs?.jaarlaag ?? plek?.jaarlaag ?? klassen[0] ?? '';

  const keuzes = periodeKeuzes(p.periodes, periodes);
  const knoppen = h('div', { class: 'btn-toggle-group', role: 'group', 'aria-label': 'Periode' });
  const tekenPeriodes = () => {
    const nu = document.activeElement;
    const focus = nu instanceof HTMLElement && knoppen.contains(nu) ? nu.dataset.periode : null;
    knoppen.replaceChildren(
      ...keuzes.map((n) =>
        h(
          'button',
          {
            type: 'button',
            class: `tog-btn tog-btn--square${periodes.includes(n) ? ' selected' : ''}`,
            'data-periode': n,
            'aria-pressed': String(periodes.includes(n)),
            onclick: () => {
              periodes = kiesPeriode(periodes, n);
              tekenPeriodes();
            },
          },
          String(n),
        ),
      ),
    );
    if (focus) knoppen.querySelector<HTMLElement>(`[data-periode="${focus}"]`)?.focus();
  };
  tekenPeriodes();

  const voet = h('span', { class: 'et-voet', role: 'status' });
  const kiezer = onderwerpen(p, hs, aan, bij, () => {
    voet.textContent = `${aantal(aan.size, 'onderwerp', 'onderwerpen')} gekozen`;
  });

  const fout = h('p', { class: 'pin-error', role: 'alert', hidden: true });
  const change = (plan: Leerlijn) => {
    bewaarHoofdstuk(
      plan,
      hs,
      { naam: naam.value, jaarlaag: klas.value, periodes, ...keuzeVerschil(boom, items, aan) },
      p.items,
    );
  };
  const velden = () => JSON.stringify([naam.value.trim(), klas.value, periodes]);
  const begin = velden();
  const save = async (d: Dialog) => {
    // What was ticked one by one and is all there becomes the whole: that is a change too.
    const { erbij, eraf } = keuzeVerschil(boom, items, aan);
    if (hs && velden() === begin && !erbij.length && !eraf.length) return d.close();
    const wrong = probleemVan(p.plan, change);
    fout.textContent = wrong ?? '';
    fout.hidden = !wrong;
    if (wrong) {
      if (!naam.value.trim()) naam.focus();
      return;
    }
    if (await p.bewaar(change, hs ? 'Hoofdstuk opgeslagen.' : 'Hoofdstuk toegevoegd.')) d.close();
  };

  const d = openDialog({
    title: hs ? (los ? 'Onderwerpen zonder hoofdstuk' : 'Hoofdstuk bewerken') : 'Nieuw hoofdstuk',
    subtitle: p.titel,
    size: 'form',
    className: 'll-venster',
    dialogId: 'll-hoofdstuk',
    fixedHeight: true,
    body: h(
      'div',
      { class: 'vak-form' },
      formRow('Naam', naam, {
        forId: 'll-naam',
        ...(los ? { hint: 'Met een naam wordt het een hoofdstuk.' } : {}),
      }),
      formRow('Klas', klas, { forId: 'll-klas' }),
      // With one periode there is nothing to choose.
      keuzes.length > 1
        ? formRow('Periode', knoppen, { hint: 'Eén periode, of twee die op elkaar volgen.' })
        : '',
      formRow('Onderwerpen', kiezer),
      fout,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: 'Opslaan', variant: 'primary', id: 'save', onClick: save },
    ],
    onClose: () => p.terug(),
  });
  d.footer.prepend(voet);
  d.setGuard(
    () => velden() !== begin || aan.size !== eerst.size || [...aan].some((x) => !eerst.has(x)),
  );
  if (bij !== undefined) {
    const naar = kiezer.querySelector<HTMLElement>(`input[value="${CSS.escape(bij)}"]`);
    naar?.scrollIntoView({ block: 'center' });
    naar?.focus();
  }
}

/** The tree of domeinen, subdomeinen and onderwerpen; `aan` follows the ticks. */
function onderwerpen(
  p: LeerlijnPagina,
  hs: Hoofdstuk | null,
  aan: Set<string>,
  bij: string | undefined,
  geteld: () => void,
): HTMLElement {
  /** Per tick where it stands besides this hoofdstuk. */
  const elders = new Map<string, Hoofdstuk[]>();
  for (const x of p.plan.hoofdstukken)
    if (x.id !== hs?.id)
      for (const v of vinkjes(p.boom, x.items)) elders.set(v, [...(elders.get(v) ?? []), x]);

  /** What follows the ticks: the boxes above them and the lines that explain. */
  const volg: (() => void)[] = [];
  const bijwerken = () => {
    for (const f of volg) f();
    geteld();
  };

  /** The box of a whole (sub)domein: ticked, not, or in between. */
  const heel = (x: KeuzeBlad | KeuzeDomein, open?: () => void): HTMLInputElement => {
    const box = h('input', { type: 'checkbox', value: x.id });
    const alle = vinkjesVan(x);
    volg.push(() => {
      const n = alle.filter((v) => aan.has(v)).length;
      box.checked = n === alle.length;
      box.indeterminate = n > 0 && n < alle.length;
    });
    box.addEventListener('change', () => {
      for (const v of alle)
        if (box.checked) aan.add(v);
        else aan.delete(v);
      if (box.checked) open?.();
      bijwerken();
    });
    return box;
  };

  /** `3 van 5`; empty while nothing of it is ticked. */
  const telling = (x: KeuzeBlad | KeuzeDomein): HTMLElement => {
    const el = h('span', { class: 'et-keuze__nr' });
    const alle = vinkjesVan(x);
    volg.push(() => {
      const n = alle.filter((v) => aan.has(v)).length;
      el.textContent = n ? `${n} van ${alle.length}` : '';
    });
    return el;
  };

  /** Where a new onderwerp goes: per domein once it is whole, else per subdomein. */
  const uitleg = (x: KeuzeBlad | KeuzeDomein, soort: string, in_?: KeuzeDomein): HTMLElement => {
    const el = h('span', { class: 'll-kies__uitleg' });
    const alle = vinkjesVan(x);
    volg.push(() => {
      const n = alle.filter((v) => aan.has(v)).length;
      const doorDomein = in_ && vinkjesVan(in_).every((v) => aan.has(v));
      const zelf = !('bladen' in x) || x.bladen[0]?.id === x.id;
      el.textContent =
        n === 0 || doorDomein
          ? ''
          : n === alle.length
            ? `Heel ${soort}: nieuwe onderwerpen horen er vanzelf bij.`
            : zelf
              ? `Een deel: nieuwe onderwerpen komen er niet vanzelf bij. Vink alles aan voor het hele ${soort}.`
              : '';
      el.hidden = !el.textContent;
    });
    return el;
  };

  const onderwerp = (o: { id: string; naam: string }): HTMLElement => {
    const box = h('input', { type: 'checkbox', value: o.id });
    volg.push(() => (box.checked = aan.has(o.id)));
    box.addEventListener('change', () => {
      if (box.checked) aan.add(o.id);
      else aan.delete(o.id);
      bijwerken();
    });
    const ook = elders.get(o.id) ?? [];
    const plek = h('span', {
      class: 'et-keuze__nr',
      title: ook.map((x) => x.naam ?? 'Zonder hoofdstuk').join(', ') || null,
    });
    if (ook.length)
      volg.push(() => {
        plek.textContent =
          `${aan.has(o.id) ? 'ook ' : ''}${ook.map(plekKort).join(', ')}`.replaceAll(' ', NBSP);
      });
    return h(
      'label',
      { class: 'et-keuze', 'data-zoek': zonder(o.naam) },
      box,
      h('span', { class: 'et-keuze__naam' }, o.naam),
      plek,
    );
  };

  const lijst = (b: KeuzeBlad) =>
    b.onderwerpen.length > 0 && h('div', { class: 'et-keuzes' }, ...b.onderwerpen.map(onderwerp));

  const subdomein = (d: KeuzeDomein, b: KeuzeBlad): HTMLElement =>
    h(
      'div',
      {
        class: 'll-kies__sub',
        role: 'group',
        'aria-label': `${b.code} ${b.naam}`,
        'data-zoek': zonder(`${b.code} ${b.naam}`),
      },
      h(
        'label',
        { class: 'et-keuze ll-kies__kop' },
        heel(b),
        h('span', { class: 'et-keuze__naam' }, `${b.code} ${b.naam}`),
        b.onderwerpen.length > 0 && telling(b),
      ),
      b.onderwerpen.length > 0 && uitleg(b, 'subdomein', d),
      lijst(b),
    );

  const klappen: { zet: (open: boolean) => void; was: () => boolean }[] = [];
  const domein = (d: KeuzeDomein): HTMLElement => {
    const zelf = d.bladen[0]?.id === d.id;
    const inhoud = h(
      'div',
      { class: 'll-kies__in' },
      uitleg(d, 'domein'),
      ...(zelf ? [lijst(d.bladen[0]!)] : d.bladen.map((b) => subdomein(d, b))),
    );
    const knop = h('button', {
      type: 'button',
      class: 'll-kies__klap',
      'aria-label': `${d.code} ${d.naam} openen`,
    });
    knop.append(h('span', { class: 'et-chevron' }));
    const zet = (open: boolean) => {
      knop.setAttribute('aria-expanded', String(open));
      inhoud.hidden = !open;
    };
    const was = () => knop.getAttribute('aria-expanded') === 'true';
    knop.addEventListener('click', () => zet(!was()));
    zet(
      vinkjesVan(d).some((v) => aan.has(v)) ||
        d.id === bij ||
        d.bladen.some((b) => b.id === bij) ||
        p.boom.length === 1,
    );
    klappen.push({ zet, was });
    return h(
      'div',
      {
        class: `ll-kies__domein${d.eigen ? ' ll-kies__domein--eigen' : ''}`,
        role: 'group',
        'aria-label': `${d.code} ${d.naam}`,
        'data-zoek': zonder(`${d.code} ${d.naam}`),
      },
      h(
        'div',
        { class: 'll-kies__balk' },
        h(
          'label',
          { class: 'et-keuze ll-kies__kop' },
          heel(d, () => zet(true)),
          h('span', { class: 'et-keuze__naam' }, `${d.code} ${d.naam}`),
          d.eigen && h('span', { class: 'et-pil et-pil--eigen' }, 'Eigen'),
          telling(d),
        ),
        knop,
      ),
      inhoud,
    );
  };

  const boom = h('div', { class: 'll-kies__boom' }, ...p.boom.map(domein));
  const niets = h(
    'p',
    { class: 'et-uitleg', role: 'status', hidden: p.boom.length > 0 },
    p.boom.length
      ? 'Geen onderwerp of subdomein gevonden.'
      : 'Er zijn nog geen onderwerpen. Vul ze in bij Eindtermen.',
  );
  const zoek = h('input', {
    type: 'search',
    'aria-label': 'Zoek onderwerp',
    placeholder: 'Zoek onderwerp of subdomein…',
    autocomplete: 'off',
    class: 'll-kies__zoek',
  });
  let voor: boolean[] | null = null;
  zoek.addEventListener('input', () => {
    const q = zonder(zoek.value.trim());
    // What was open before the search comes back after it.
    if (q && !voor) voor = klappen.map((k) => k.was());
    const raak = (el: HTMLElement) => (el.dataset.zoek ?? '').includes(q);
    const toon = (
      els: Iterable<HTMLElement>,
      alles: boolean,
      diep: (el: HTMLElement) => boolean,
    ) => {
      let some = false;
      for (const el of els) {
        const zelf = alles || raak(el);
        const in_ = diep(el) || zelf;
        el.hidden = !in_;
        some ||= in_;
      }
      return some;
    };
    const rijen = (el: HTMLElement, alles: boolean) =>
      toon(el.querySelectorAll<HTMLElement>('label[data-zoek]'), alles, () => false);
    const some = toon(boom.querySelectorAll<HTMLElement>('.ll-kies__domein'), !q, (d) => {
      const heelD = !q || raak(d);
      const subs = [...d.querySelectorAll<HTMLElement>('.ll-kies__sub')];
      if (!subs.length) return rijen(d, heelD);
      return toon(subs, heelD, (b) => rijen(b, heelD || raak(b)));
    });
    niets.hidden = some;
    klappen.forEach((k, i) => k.zet(q ? true : (voor?.[i] ?? k.was())));
    if (!q) voor = null;
  });
  bijwerken();
  return h(
    'div',
    { class: 'll-kies' },
    p.boom.length > 0 && h('div', { class: 'll-kies__zoekbalk' }, zoek),
    boom,
    niets,
  );
}
