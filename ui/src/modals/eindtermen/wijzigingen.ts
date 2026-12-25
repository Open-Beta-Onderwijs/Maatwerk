// SPDX-License-Identifier: AGPL-3.0-or-later

// "Wijzigingen bekijken": the badges of the list in one window, to handle one by one (M5 decision
// 41). A programme that ends is one row, whatever the number of its domeinen.

import { openDialog } from '../../components/dialog';
import type { EindtermenLijst, EindtermenMelding } from '../../domain/eindtermen';
import { bladNaam, handelAf, neemVoorstel } from '../../domain/eindtermen-lijst';
import { h } from '../../utils/dom';
import { plekVan, programmasDieVervallen } from './meldingen';
import type { EindtermenPagina } from './pagina';

export function openWijzigingen(p: EindtermenPagina): void {
  const body = h('div', { class: 'et-venster' });
  let bezig = false;
  const doe = async (change: (l: EindtermenLijst) => void) => {
    if (bezig) return;
    bezig = true;
    try {
      if (await p.bewaar(change)) teken();
    } finally {
      bezig = false;
    }
  };
  const knop = (label: string, change: (l: EindtermenLijst) => void, naam: string, main = false) =>
    h(
      'button',
      {
        type: 'button',
        class: `btn btn--${main ? 'primary' : 'secondary'} btn--sm`,
        'aria-label': `${label}: ${naam}`,
        onclick: () => void doe(change),
      },
      label,
    );
  const rij = (naam: string, onder: string, ...knoppen: HTMLElement[]) =>
    h(
      'li',
      { class: 'et-wijziging' },
      h(
        'span',
        { class: 'et-wijziging__tekst' },
        h('b', {}, naam),
        h('span', { class: 'et-uitleg' }, onder),
      ),
      ...knoppen,
    );
  const blok = (kop: string, uitleg: string, rijen: HTMLElement[]) =>
    rijen.length > 0 &&
    h(
      'section',
      { class: 'et-groep', 'aria-label': kop },
      h('h3', { class: 'et-groep__kop' }, kop),
      h('p', { class: 'et-uitleg' }, uitleg),
      h('ul', { class: 'et-wijzigingen' }, ...rijen),
    );
  const plek = (id: string) => {
    const b = plekVan(p, id);
    return b ? bladNaam(b) : 'Onbekende plek';
  };

  function teken(): void {
    const { meldingen } = p.stand;
    const suggesties = p.catalogus.programmas.flatMap((x) => x.suggesties);
    const nieuw = meldingen.flatMap((m) => {
      const s = m.soort === 'nieuw' && suggesties.find((x) => x.id === m.id);
      return s
        ? [
            rij(
              s.naam,
              plek(s.onder),
              knop('Niet toevoegen', (l) => handelAf(l, [m]), s.naam),
              knop('Toevoegen', (l) => neemVoorstel(l, s), s.naam, true),
            ),
          ]
        : [];
    });
    const weg = meldingen.flatMap((m) => {
      const o = m.soort === 'vervalt' && p.lijst.onderwerpen.find((x) => x.id === m.onderwerp);
      if (!o || m.soort !== 'vervalt') return [];
      // Two onderwerpen of one suggestion have one badge to handle.
      const same = meldingen.filter((x): x is EindtermenMelding => x.id === m.id);
      return [
        rij(
          o.naam,
          `${plek(o.onder)} · na examenjaar ${m.tm}`,
          knop('Gezien', (l) => handelAf(l, same), o.naam),
        ),
      ];
    });
    const programmas = programmasDieVervallen(p).map((x) =>
      rij(
        x.naam,
        `Laatste examenjaar: ${x.tm}`,
        knop('Gezien', (l) => handelAf(l, x.meldingen), x.naam),
      ),
    );
    const focus = document.activeElement;
    const all = [
      blok(
        'Nieuwe voorstellen',
        'Voorgestelde onderwerpen die nog niet in de lijst staan. Veel tegelijk kiezen kan met "Voorgestelde onderwerpen laden".',
        nieuw,
      ),
      blok(
        'Onderwerpen die vervallen',
        'Ze horen na dat examenjaar niet meer bij het examenprogramma. Ze blijven in de lijst tot de sectie ze verwijdert.',
        weg,
      ),
      blok(
        'Examenprogramma’s die vervallen',
        'De onderwerpen en koppelingen blijven staan. Het nieuwe programma komt met een update van Maatwerk.',
        programmas,
      ),
    ].filter((x) => x !== false);
    body.replaceChildren(
      ...(all.length ? all : [h('p', { role: 'status' }, 'Alles is afgehandeld.')]),
    );
    // The row that was handled is gone: the next one, else the window.
    if (focus instanceof HTMLElement && !focus.isConnected)
      (body.querySelector<HTMLElement>('button') ?? d?.el)?.focus();
  }

  let d: ReturnType<typeof openDialog> | null = null;
  teken();
  d = openDialog({
    title: 'Wijzigingen bekijken',
    subtitle: `${p.titel}. Bestaande koppelingen blijven werken.`,
    size: 'form',
    dialogId: 'et-wijzigingen',
    body,
    footer: [{ label: 'Sluiten', onClick: 'close' }],
    onClose: () => p.terug(),
  });
}
