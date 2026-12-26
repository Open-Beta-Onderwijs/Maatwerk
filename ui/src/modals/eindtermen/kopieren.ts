// SPDX-License-Identifier: AGPL-3.0-or-later

// "Kopieer onderwerpen van …" (M5 decisions 44, 105, 131) with "Komt onder" (in no board): per
// subdomein of the other list one choice of where its onderwerpen go. Filled in only where code and
// name agree; what has no place is not copied, and the window says how many.

import { openDialog } from '../../components/dialog';
import type { EindtermenCatalogus, EindtermenVraag, LijstStand } from '../../domain/eindtermen';
import {
  bladen,
  kopieVoorstel,
  lijstVan,
  live,
  naamBezet,
  plekNaam,
  type KopieDomein,
  type KopieGroep,
  type KopieVoorstel,
} from '../../domain/eindtermen-lijst';
import { userMessage } from '../../bridge/errors';
import { h } from '../../utils/dom';
import { aantal, plekOpties, type EindtermenPagina } from './pagina';

/** Another list of the sectie. */
export interface KopieBron {
  vraag: EindtermenVraag;
  titel: string;
  stand: LijstStand;
}

export interface KopieBronnen {
  /** The other lists of the sectie that have something, those of the same vak first. */
  bronnen(): Promise<KopieBron[]>;
  catalogus(vraag: EindtermenVraag): Promise<EindtermenCatalogus>;
}

interface Groep extends KopieGroep {
  gekozen: Set<string>;
  /** What the user unticked: another place does not tick it again. */
  uit: Set<string>;
}

export function openKopieren(p: EindtermenPagina, api: KopieBronnen): void {
  let bronnen: KopieBron[] = [];
  let bron: KopieBron | undefined;
  let groepen: Groep[] = [];
  let domeinen: (KopieDomein & { gekozen: boolean })[] = [];
  let seq = 0;

  const voet = h('span', { class: 'et-voet', role: 'status' });
  const inhoud = h('div', { class: 'et-groepen' }, h('p', { class: 'et-uitleg' }, 'Laden…'));
  const van = h('select', { id: 'et-van', disabled: true });

  const meeMet = (g: Groep) => (g.naar ? g.rijen.filter((r) => g.gekozen.has(r.id)) : []);
  const tel = () => {
    const mee = groepen.reduce((n, g) => n + meeMet(g).length, 0);
    const eigen = domeinen.filter((x) => x.gekozen && !x.staatEr).length;
    const zonder = groepen.reduce((n, g) => n + (g.naar ? 0 : g.gekozen.size), 0);
    const parts = [
      ...(mee || !eigen ? [aantal(mee, 'onderwerp', 'onderwerpen')] : []),
      ...(eigen ? [aantal(eigen, 'eigen domein', 'eigen domeinen')] : []),
    ];
    voet.textContent =
      `${parts.join(' en ')} gekozen` +
      (zonder ? ` · ${zonder} zonder plek ${zonder === 1 ? 'gaat' : 'gaan'} niet mee` : '');
    const ok = d.footer.querySelector<HTMLButtonElement>('[data-action="copy"]');
    if (ok) ok.disabled = mee + eigen === 0;
  };

  /** What is ticked when the place changes: not what the target has, by itself or by name. */
  const vulIn = (g: Groep) => {
    g.gekozen = new Set(
      g.rijen.flatMap((r) =>
        r.staatEr || g.uit.has(r.id) || naamBezet(p.lijst, g.naar, r.naam) ? [] : [r.id],
      ),
    );
  };

  function groepEl(g: Groep, i: number): HTMLElement {
    const id = `et-onder-${i}`;
    const kop = g.van ? plekNaam(g.van) : 'Zonder subdomein';
    const vast = g.rijen.every((r) => r.staatEr);
    const zelfde = p.bladen.filter((b) => g.zelfdeNaam.includes(b.id));
    const kies = h(
      'select',
      { id },
      h('option', { value: '' }, 'Kies een plek…'),
      zelfde.length > 0 &&
        h(
          'optgroup',
          { label: 'Zelfde naam' },
          ...zelfde.map((b) => h('option', { value: b.id }, plekNaam(b))),
        ),
      ...plekOpties(p.bladen),
    );
    kies.value = g.naar ?? '';
    const el = h('div', { class: 'et-groep', role: 'group', 'aria-label': kop });
    const rijen = () =>
      h(
        'div',
        { class: 'et-keuzes' },
        ...g.rijen.map((r) => {
          const box = h('input', {
            type: 'checkbox',
            value: r.id,
            checked: r.staatEr || g.gekozen.has(r.id),
            disabled: r.staatEr,
          });
          box.addEventListener('change', () => {
            const [bij, af] = box.checked ? [g.gekozen, g.uit] : [g.uit, g.gekozen];
            bij.add(r.id);
            af.delete(r.id);
            tel();
          });
          const hint = r.staatEr
            ? ' (staat er al)'
            : naamBezet(p.lijst, g.naar, r.naam)
              ? ' (deze naam staat er al)'
              : '';
          return h(
            'label',
            { class: `et-keuze${r.staatEr ? ' et-keuze--vast' : ''}` },
            box,
            h('span', { class: 'et-keuze__naam' }, `${r.naam}${hint}`),
          );
        }),
      );
    let lijst = rijen();
    kies.addEventListener('change', () => {
      g.naar = kies.value || null;
      el.classList.toggle('et-groep--open', !g.naar);
      vulIn(g);
      const next = rijen();
      lijst.replaceWith(next);
      lijst = next;
      tel();
    });
    el.classList.toggle('et-groep--open', !g.naar && !vast);
    el.append(
      h(
        'div',
        { class: 'et-kopie-kop' },
        h('h3', { class: 'et-groep__kop' }, kop),
        !vast && h('label', { for: id, class: 'et-uitleg' }, 'Komt onder'),
        !vast && kies,
      ),
      lijst,
    );
    return el;
  }

  function domeinEl(x: (typeof domeinen)[number]): HTMLElement {
    const box = h('input', {
      type: 'checkbox',
      value: x.id,
      checked: x.staatEr || x.gekozen,
      disabled: x.staatEr,
    });
    box.addEventListener('change', () => {
      x.gekozen = box.checked;
      tel();
    });
    const { subdomeinen, onderwerpen } = x.deels ?? x;
    const wat = [
      ...(subdomeinen ? [aantal(subdomeinen, 'subdomein', 'subdomeinen')] : []),
      ...(onderwerpen || !x.deels ? [aantal(onderwerpen, 'onderwerp', 'onderwerpen')] : []),
    ].join(', ');
    const hint = x.staatEr
      ? ' (staat er al)'
      : x.deels
        ? ' (staat er deels al)'
        : x.naamBezet
          ? ' (deze naam staat er al)'
          : '';
    return h(
      'label',
      { class: `et-keuze${x.staatEr ? ' et-keuze--vast' : ''}` },
      box,
      h('span', { class: 'et-code' }, x.code),
      h('span', { class: 'et-keuze__naam' }, `${x.naam}${hint}`),
      h('span', { class: 'et-keuze__nr' }, x.deels ? `nog ${wat}` : wat),
    );
  }

  function teken(voorstel: KopieVoorstel): void {
    groepen = voorstel.groepen.map((g) => {
      const groep = { ...g, gekozen: new Set<string>(), uit: new Set<string>() };
      vulIn(groep);
      return groep;
    });
    domeinen = voorstel.domeinen.map((x) => ({ ...x, gekozen: !x.staatEr && !x.naamBezet }));
    // What still needs a choice first: with many onderwerpen it is otherwise easily missed.
    const klaar = (g: Groep) => !!g.naar || g.rijen.every((r) => r.staatEr);
    const kies = groepen.filter((g) => !klaar(g));
    const goed = groepen.filter(klaar);
    const deel = (kop: string, uitleg: string, items: HTMLElement[]) =>
      items.length > 0 &&
      h(
        'section',
        { class: 'et-deel', 'aria-label': kop },
        h('h3', { class: 'et-kopje' }, kop),
        h('p', { class: 'et-uitleg' }, uitleg),
        ...items,
      );
    const nr = new Map(groepen.map((g, i) => [g, i]));
    const els = (list: Groep[]) => list.map((g) => groepEl(g, nr.get(g)!));
    const parts = [
      deel(
        'Kies waar deze onder komen',
        p.bladen.length
          ? 'Code en naam van deze subdomeinen zijn in de twee lijsten niet gelijk. Zonder keuze gaan de onderwerpen niet mee.'
          : 'Deze lijst heeft nog geen domeinen. Maak eerst een eigen domein, of neem hieronder een eigen domein als geheel over.',
        els(kies),
      ),
      deel(
        'Zelfde subdomein',
        'Code en naam zijn gelijk, daarom is de plek al ingevuld. Je kunt een andere kiezen.',
        els(goed),
      ),
      deel(
        'Eigen domeinen',
        'Gaan als geheel mee, met hun subdomeinen en onderwerpen.' +
          (domeinen.some((x) => x.deels)
            ? ' Van een domein dat er deels al staat komt de rest erbij, ook wat je hier eerder hebt verwijderd.'
            : ''),
        domeinen.length ? [h('div', { class: 'et-domeinkeuzes' }, ...domeinen.map(domeinEl))] : [],
      ),
    ].filter((x) => x !== false);
    inhoud.replaceChildren(...parts);
    tel();
  }

  async function kiesBron(b: KopieBron): Promise<void> {
    const mine = ++seq;
    bron = b;
    const catalogus = await api.catalogus(b.vraag);
    if (mine !== seq) return;
    const lijst = lijstVan(b.stand);
    teken(
      kopieVoorstel(
        { lijst, bladen: bladen(catalogus, lijst, b.stand.nummers), nummers: b.stand.nummers },
        p,
      ),
    );
  }

  const fout = (e: unknown) =>
    inhoud.replaceChildren(h('p', { class: 'pin-error' }, `Laden mislukt: ${userMessage(e)}`));
  van.addEventListener('change', () => {
    const b = bronnen[Number(van.value)];
    if (b) kiesBron(b).catch(fout);
  });

  const d = openDialog({
    title: 'Onderwerpen kopiëren',
    subtitle: `Naar ${p.titel}. De kopie is van deze lijst: later wijzigen in de ene verandert de andere niet.`,
    size: 'form',
    fixedHeight: true,
    dialogId: 'et-kopieren',
    body: h(
      'div',
      { class: 'et-venster' },
      h('div', { class: 'et-balk' }, h('label', { for: 'et-van' }, 'Kopieer van'), van),
      inhoud,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      {
        label: 'Kopiëren',
        variant: 'primary',
        id: 'copy',
        onClick: async (dialog) => {
          if (!bron) return;
          const wat = [
            ...domeinen.flatMap((x) =>
              x.gekozen && !x.staatEr ? [{ id: x.id, onder: null }] : [],
            ),
            ...groepen.flatMap((g) => meeMet(g).map((r) => ({ id: r.id, onder: g.naar }))),
          ];
          const { vak, schoolsoort } = bron.vraag;
          if (await p.actie({ soort: 'kopieer', vak, schoolsoort, wat }, 'Gekopieerd.'))
            dialog.close();
        },
      },
    ],
    onClose: () => p.terug(),
  });
  d.footer.prepend(voet);
  tel();
  api
    .bronnen()
    .then(async (list) => {
      bronnen = list;
      if (!list[0]) {
        voet.textContent = '';
        inhoud.replaceChildren(
          h('p', {}, 'De sectie heeft nog geen andere lijst met onderwerpen om van te kopiëren.'),
        );
        return;
      }
      van.replaceChildren(...list.map((b, i) => h('option', { value: String(i) }, b.titel)));
      van.disabled = false;
      await kiesBron(list[0]);
    })
    .catch(fout);
}

/** Whether a list has anything to copy. */
export const heeftInhoud = (stand: LijstStand): boolean => {
  const l = lijstVan(stand);
  return live(l.onderwerpen).length + live(l.domeinen).length > 0;
};
