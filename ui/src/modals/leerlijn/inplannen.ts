// SPDX-License-Identifier: AGPL-3.0-or-later

// "Inplannen" and "Verplaatsen" (step M5.6): where an onderwerp or a whole (sub)domein goes, without
// dragging: into a hoofdstuk, or in a periode without one.

import { openDialog, type Dialog } from '../../components/dialog';
import type { Leerlijn } from '../../domain/eindtermen';
import { hoofdstukNaam, inTijd, plaatsItem, type Plek } from '../../domain/leerlijn';
import { heelGeworden, itemNaam, type LeerlijnItem } from '../../domain/leerlijn-items';
import { periodeKeuzes } from '../../domain/periodes';
import { formRow } from '../../screens/instellingen/card';
import { h } from '../../utils/dom';
import { probleemVan } from '../eindtermen/pagina';
import { jaarlagen, type LeerlijnPagina } from './pagina';

/** `van`: the hoofdstuk it leaves; null: it is planned (once more). */
export function openInplannen(p: LeerlijnPagina, item: LeerlijnItem, van: string | null): void {
  const plekken: Plek[] = [];
  const optie = (plek: Plek, label: string) => {
    plekken.push(plek);
    return h('option', { value: plekken.length - 1 }, label);
  };
  const kies = h(
    'select',
    { id: 'll-plek', autofocus: true },
    h('option', { value: '' }, 'Kies een plek…'),
    ...jaarlagen(p).map((j) =>
      h(
        'optgroup',
        { label: `Klas ${j}` },
        ...inTijd(p.plan)
          .filter((x) => x.jaarlaag === j && x.naam !== undefined && x.id !== van)
          .map((x) =>
            optie({ hoofdstuk: x.id }, `${hoofdstukNaam(x)} (periode ${x.periodes.join(' en ')})`),
          ),
        ...periodeKeuzes(p.periodes).map((n) =>
          optie({ jaarlaag: j, periode: n }, `Periode ${n}, zonder hoofdstuk`),
        ),
      ),
    ),
  );
  const fout = h('p', { class: 'pin-error', role: 'alert', hidden: true });
  const zegFout = (text: string | null) => {
    fout.textContent = text ?? '';
    fout.hidden = !text;
  };
  const save = async (d: Dialog) => {
    const plek = kies.value === '' ? undefined : plekken[Number(kies.value)];
    if (!plek) {
      zegFout('Kies een plek.');
      return kies.focus();
    }
    let heel: string | null = null;
    const change = (plan: Leerlijn) => {
      heel = plaatsItem(plan, p, item.id, van, plek);
    };
    const wrong = probleemVan(p.plan, change);
    zegFout(wrong);
    if (wrong) return kies.focus();
    const gezegd = () => `${van ? 'Verplaatst.' : 'Ingepland.'}${heelGeworden(p.items, heel)}`;
    if (await p.bewaar(change, gezegd)) d.close();
  };
  openDialog({
    title: van ? 'Verplaatsen' : 'Inplannen',
    subtitle: itemNaam(item),
    size: 'md',
    dialogId: 'll-inplannen',
    body: h('div', { class: 'vak-form' }, formRow('Plek', kies, { forId: 'll-plek' }), fout),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: van ? 'Verplaatsen' : 'Inplannen', variant: 'primary', id: 'save', onClick: save },
    ],
    onClose: () => p.terug(),
  });
}
