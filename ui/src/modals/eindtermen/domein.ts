// SPDX-License-Identifier: AGPL-3.0-or-later

// "Eigen domein" (board 141) with its subdomeinen, and the small window with one name: an own
// domein or subdomein renamed, or a subdomein added.

import { openDialog, type Dialog } from '../../components/dialog';
import type { EindtermenLijst } from '../../domain/eindtermen';
import { live, voegDomeinToe } from '../../domain/eindtermen-lijst';
import { formRow } from '../../screens/instellingen/card';
import { h } from '../../utils/dom';
import { probleem, type EindtermenPagina } from './pagina';

/** The red line under a form. */
function foutregel() {
  const el = h('p', { class: 'pin-error', role: 'alert', hidden: true });
  return {
    el,
    toon(text: string | null) {
      el.textContent = text ?? '';
      el.hidden = !text;
    },
  };
}

export function openEigenDomein(p: EindtermenPagina): void {
  const nr = `X${live(p.lijst.domeinen).length + 1}`;
  const naam = h('input', { type: 'text', id: 'ed-naam', autocomplete: 'off', autofocus: true });
  const fout = foutregel();
  const rijen = h('div', { class: 'et-subs' });
  const velden = () => [...rijen.querySelectorAll<HTMLInputElement>('input')];
  const nummer = () =>
    [...rijen.children].forEach((rij, i) => {
      const code = `${nr}.${i + 1}`;
      rij.querySelector('.et-code')!.textContent = code;
      rij.querySelector('input')!.setAttribute('aria-label', `Naam subdomein ${code}`);
      rij.querySelector('button')!.setAttribute('aria-label', `Subdomein ${code} verwijderen`);
    });
  const plus = h('button', { type: 'button', class: 'et-plus' }, '+ Eigen subdomein');
  const erbij = () => {
    const input = h('input', { type: 'text', autocomplete: 'off' });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !input.value.trim()) return;
      e.preventDefault();
      erbij();
    });
    const weg = h('button', { type: 'button', class: 'btn btn--icon' }, '✕');
    const rij = h('div', { class: 'et-sub-rij' }, h('span', { class: 'et-code' }), input, weg);
    weg.addEventListener('click', () => {
      rij.remove();
      nummer();
      (velden().at(-1) ?? plus).focus();
    });
    rijen.append(rij);
    nummer();
    input.focus();
  };
  plus.addEventListener('click', erbij);

  const change = (l: EindtermenLijst) => {
    voegDomeinToe(
      l,
      naam.value,
      velden().map((i) => i.value),
    );
  };
  const save = async (d: Dialog) => {
    const wrong = probleem(p, change);
    fout.toon(wrong);
    if (wrong) {
      if (!naam.value.trim()) naam.focus();
      return;
    }
    if (await p.bewaar(change, `Eigen domein "${naam.value.trim()}" toegevoegd.`)) d.close();
  };
  const d = openDialog({
    title: 'Eigen domein',
    subtitle: p.titel,
    size: 'form',
    className: 'et-domein',
    dialogId: 'et-domein',
    body: h(
      'div',
      { class: 'vak-form' },
      formRow(
        'Code',
        h(
          'div',
          { class: 'et-code-uitleg' },
          h('span', { class: 'et-code et-code--domein' }, nr),
          h(
            'span',
            { class: 'et-uitleg' },
            'Maatwerk nummert zelf. De X laat zien dat het domein van de sectie is.',
          ),
        ),
      ),
      formRow('Naam', naam, { forId: 'ed-naam' }),
      formRow(
        'Subdomeinen',
        h(
          'div',
          { class: 'et-subs-blok' },
          rijen,
          plus,
          h(
            'span',
            { class: 'et-uitleg' },
            'Mag leeg blijven: dan staan de onderwerpen direct onder het domein.',
          ),
        ),
      ),
      fout.el,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: 'Domein toevoegen', variant: 'primary', id: 'save', onClick: save },
    ],
    onClose: () => p.terug(),
  });
  d.setGuard(() => [naam, ...velden()].some((i) => !!i.value.trim()));
}

export interface NaamVenster {
  titel: string;
  label: string;
  naam?: string;
  uitleg?: string | null;
  knop: string;
  change: (l: EindtermenLijst, naam: string) => void;
  done: (naam: string) => string;
}

export function openNaam(p: EindtermenPagina, o: NaamVenster): void {
  const naam = h('input', {
    type: 'text',
    id: 'et-naam',
    value: o.naam ?? '',
    autocomplete: 'off',
    autofocus: true,
  });
  const fout = foutregel();
  const change = (l: EindtermenLijst) => o.change(l, naam.value);
  const save = async (d: Dialog) => {
    if (naam.value.trim() === o.naam) return d.close();
    const wrong = probleem(p, change);
    fout.toon(wrong);
    if (wrong) return naam.focus();
    if (await p.bewaar(change, o.done(naam.value.trim()))) d.close();
  };
  const d = openDialog({
    title: o.titel,
    subtitle: p.titel,
    size: 'md',
    dialogId: 'et-naam-venster',
    body: h(
      'div',
      { class: 'vak-form' },
      formRow(o.label, naam, { forId: 'et-naam', ...(o.uitleg ? { hint: o.uitleg } : {}) }),
      fout.el,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: o.knop, variant: 'primary', id: 'save', onClick: save },
    ],
    onClose: () => p.terug(),
  });
  naam.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    d.footer.querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
  });
  naam.select();
  d.setGuard(() => naam.value.trim() !== (o.naam ?? ''));
}
