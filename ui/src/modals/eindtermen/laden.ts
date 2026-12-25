// SPDX-License-Identifier: AGPL-3.0-or-later

// "Voorgestelde onderwerpen laden" (board 141): the suggestions of the app per subdomein, with what
// the list already has ticked and locked. What stays unticked counts as handled (M5 decision 112).

import { openDialog } from '../../components/dialog';
import type { Suggestie } from '../../domain/eindtermen';
import { bladNaam, naamBezet, programmaBladen } from '../../domain/eindtermen-lijst';
import { h } from '../../utils/dom';
import { aantal, type EindtermenPagina } from './pagina';

export function openLaden(p: EindtermenPagina): void {
  const met = p.catalogus.programmas.filter((x) => x.suggesties.length);
  if (!met.length) return;
  let programma = met[0]!;
  const gekozen = new Set<string>();
  const loaded = new Set(
    p.lijst.onderwerpen.flatMap((o) => (o.bron !== undefined && !o.archief ? [o.bron] : [])),
  );
  const zelfde = (s: Suggestie) => naamBezet(p.lijst, s.onder, s.naam);
  const nieuw = () => programma.suggesties.filter((s) => !loaded.has(s.id));

  const voet = h('span', { class: 'et-voet', role: 'status' });
  const groepen = h('div', { class: 'et-groepen' });
  const tel = () => {
    const n = nieuw().filter((s) => gekozen.has(s.id)).length;
    voet.textContent = n
      ? `${aantal(n, 'nieuw onderwerp', 'nieuwe onderwerpen')} gekozen`
      : 'Geen nieuwe onderwerpen gekozen';
    const ok = d.footer.querySelector<HTMLButtonElement>('[data-action="load"]');
    if (ok) ok.disabled = !n;
  };
  const rij = (s: Suggestie) => {
    const staatEr = loaded.has(s.id);
    const box = h('input', {
      type: 'checkbox',
      value: s.id,
      checked: staatEr || gekozen.has(s.id),
      disabled: staatEr,
    });
    box.addEventListener('change', () => {
      if (box.checked) gekozen.add(s.id);
      else gekozen.delete(s.id);
      tel();
    });
    const hint = staatEr ? ' (staat er al)' : zelfde(s) ? ' (deze naam staat er al)' : '';
    return h(
      'label',
      { class: `et-keuze${staatEr ? ' et-keuze--vast' : ''}` },
      box,
      h('span', { class: 'et-keuze__naam' }, `${s.naam}${hint}`),
      s.syllabus.length > 0 && h('span', { class: 'et-keuze__nr' }, s.syllabus.join(', ')),
    );
  };
  const teken = () => {
    groepen.replaceChildren(
      ...programmaBladen(programma.domeinen).flatMap((b) => {
        const hier = programma.suggesties.filter((s) => s.onder === b.id);
        if (!hier.length) return [];
        return [
          h(
            'div',
            { class: 'et-groep', role: 'group', 'aria-label': bladNaam(b) },
            h('h3', { class: 'et-groep__kop' }, bladNaam(b)),
            h('div', { class: 'et-keuzes' }, ...hier.map(rij)),
          ),
        ];
      }),
    );
    tel();
  };
  /** Ticked at first: all that is new, not what was refused before or has a name that is taken. */
  const begin = () => {
    gekozen.clear();
    for (const s of nieuw())
      if (!p.lijst.afgehandeld?.[s.id]?.nieuw && !zelfde(s)) gekozen.add(s.id);
    teken();
  };
  const alles = (on: boolean) =>
    h(
      'button',
      {
        type: 'button',
        class: 'btn btn--text btn--sm',
        onclick: () => {
          for (const s of nieuw())
            if (on) gekozen.add(s.id);
            else gekozen.delete(s.id);
          teken();
        },
      },
      on ? 'Alles kiezen' : 'Niets kiezen',
    );
  const welk = h(
    'select',
    { 'aria-label': 'Examenprogramma' },
    ...met.map((x) => h('option', { value: x.id }, x.naam)),
  );
  welk.addEventListener('change', () => {
    programma = met.find((x) => x.id === welk.value) ?? programma;
    begin();
  });

  const d = openDialog({
    title: 'Voorgestelde onderwerpen laden',
    subtitle: `${p.titel}. Na het laden zijn ze van de sectie: hernoemen en verwijderen kan altijd.`,
    size: 'form',
    dialogId: 'et-laden',
    body: h(
      'div',
      { class: 'et-venster' },
      h('div', { class: 'et-balk' }, met.length > 1 && welk, alles(true), alles(false)),
      groepen,
      h(
        'p',
        { class: 'et-uitleg' },
        'Onderdelen zonder voorstellen staan hier niet: die vult de sectie zelf in. Wat je niet ' +
          'aanvinkt, zie je niet meer als nieuw voorstel. Je kunt het hier later alsnog laden.',
      ),
      h('p', { class: 'et-uitleg' }, p.catalogus.vermelding),
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      {
        label: 'Onderwerpen laden',
        variant: 'primary',
        id: 'load',
        onClick: async (dialog) => {
          const ids = nieuw().flatMap((s) => (gekozen.has(s.id) ? [s.id] : []));
          const done = `${aantal(ids.length, 'onderwerp', 'onderwerpen')} geladen.`;
          if (await p.actie({ soort: 'laad', programma: programma.id, gekozen: ids }, done))
            dialog.close();
        },
      },
    ],
    onClose: () => p.terug(),
  });
  d.footer.prepend(voet);
  begin();
}
