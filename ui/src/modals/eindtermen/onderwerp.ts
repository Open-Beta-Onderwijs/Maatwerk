// SPDX-License-Identifier: AGPL-3.0-or-later

// One onderwerp: its name, its place, and for an own domein the bovenbouw subdomein it prepares for
// (M5 decision 47; in no board). Hernoemen, Verplaatsen and "Bereidt voor op" open the same window,
// each with its own field first.

import { openDialog, type Dialog } from '../../components/dialog';
import type { EindtermenLijst, Onderwerp } from '../../domain/eindtermen';
import { bladNaam, wijzigOnderwerp, type Blad } from '../../domain/eindtermen-lijst';
import { formRow } from '../../screens/instellingen/card';
import { h } from '../../utils/dom';
import { plekOpties, probleem, type EindtermenPagina } from './pagina';

/** The programme places of one vak of the sectie, for "Bereidt voor op". */
export interface VakBladen {
  vak: string;
  bladen: Blad[];
}

export type OnderwerpVeld = 'naam' | 'onder' | 'bereidt';

export function openOnderwerp(
  p: EindtermenPagina,
  o: Onderwerp,
  veld: OnderwerpVeld,
  bovenbouw: readonly VakBladen[],
): void {
  const naam = h('input', { type: 'text', id: 'ow-naam', value: o.naam, autocomplete: 'off' });
  const plek = p.bladen.some((b) => b.id === o.onder);
  const onder = h(
    'select',
    { id: 'ow-onder' },
    // A place that this app does not know stays until another one is chosen.
    !plek && h('option', { value: o.onder }, 'Onbekende plek'),
    ...plekOpties(p.bladen),
  );
  onder.value = o.onder;

  // The window chooses one; a list with more keeps the others.
  const [eerste = '', ...rest] = o.bereidtVoorOp ?? [];
  const known = bovenbouw.some((v) => v.bladen.some((b) => b.id === eerste));
  const bereidt = h(
    'select',
    { id: 'ow-bereidt' },
    h('option', { value: '' }, 'Niet ingevuld'),
    eerste && !known && h('option', { value: eerste }, 'Onbekend subdomein'),
    ...bovenbouw.map((v) =>
      h(
        'optgroup',
        { label: v.vak },
        ...v.bladen.map((b) => h('option', { value: b.id }, bladNaam(b))),
      ),
    ),
  );
  bereidt.value = eerste;
  const isEigen = () => p.bladen.find((b) => b.id === onder.value)?.eigen ?? false;
  const toonBereidt = () => (isEigen() && bovenbouw.length > 0) || !!eerste;
  const bereidtRij = formRow('Bereidt voor op', bereidt, {
    forId: 'ow-bereidt',
    hint: 'Mag leeg blijven. Zo zien collega’s bij welk deel van het examenprogramma dit hoort; er verandert verder niets door.',
  });
  const update = () => (bereidtRij.hidden = !toonBereidt());
  onder.addEventListener('change', update);
  update();

  const fout = h('p', { class: 'pin-error', role: 'alert', hidden: true });
  const now = () => JSON.stringify([naam.value.trim(), onder.value, bereidt.value]);
  const start = now();
  const change = (l: EindtermenLijst) =>
    wijzigOnderwerp(l, o.id, {
      naam: naam.value,
      onder: onder.value,
      ...(bereidt.value === eerste
        ? {}
        : {
            bereidtVoorOp: [bereidt.value, ...rest].filter(
              (x, i, all) => x && all.indexOf(x) === i,
            ),
          }),
    });
  const save = async (d: Dialog) => {
    if (now() === start) return d.close();
    const wrong = probleem(p, change);
    fout.textContent = wrong ?? '';
    fout.hidden = !wrong;
    if (wrong) return naam.focus();
    if (await p.bewaar(change, `"${naam.value.trim()}" opgeslagen.`)) d.close();
  };
  const d = openDialog({
    title: 'Onderwerp wijzigen',
    subtitle: p.titel,
    size: 'form',
    dialogId: 'et-onderwerp',
    body: h(
      'div',
      { class: 'vak-form' },
      formRow('Naam', naam, { forId: 'ow-naam' }),
      formRow('Staat onder', onder, { forId: 'ow-onder' }),
      bereidtRij,
      h(
        'p',
        { class: 'et-uitleg' },
        'Koppelingen met toetsvragen, opdrachten en de leerlijn blijven.',
      ),
      fout,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: 'Opslaan', variant: 'primary', id: 'save', onClick: save },
    ],
    onClose: () => p.terug(),
  });
  d.setGuard(() => now() !== start);
  naam.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    d.footer.querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
  });
  if (veld === 'naam') naam.select();
  ({ naam, onder, bereidt })[veld].focus();
}
