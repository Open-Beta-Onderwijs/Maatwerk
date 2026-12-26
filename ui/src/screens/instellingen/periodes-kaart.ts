// SPDX-License-Identifier: AGPL-3.0-or-later

// The card Periodes of Instellingen › School (M5 decisions 49 and 134): 1 to 5. A number below a
// periode with toetsen or PO's of this school year or later cannot be chosen, and the line under it
// says why; core checks it again at the save.

import {
  aantalPeriodes,
  blijftStaan,
  laagsteUitleg,
  PERIODE_AANTALLEN,
  verlaagReden,
} from '../../domain/periodes';
import type { PeriodeGebruiken } from '../../domain/vak-catalogue';
import type { School } from '../../store';
import { el, h } from '../../utils/dom';
import { formRow, settingsCard } from './card';

export interface PeriodesKaart {
  card: HTMLElement;
  /** The chosen number, or null when it is the saved one. */
  gekozen(): number | null;
  /**
   * The school as saved, or what sits in the periodes now: null when that cannot be read,
   * undefined while it is being read.
   */
  toon(school: School, gebruik: PeriodeGebruiken | null | undefined): void;
}

export function periodesKaart(gewijzigd: () => void): PeriodesKaart {
  let bewaard = 0;
  let keuze = 0;
  let gebruik: PeriodeGebruiken | null | undefined;
  const { card, body } = settingsCard({
    title: 'Periodes',
    line:
      "Het aantal periodes van een schooljaar. Je ziet ze bij toetsen en PO's, in het filter van " +
      'Toetsen en in de doorlopende leerlijn.',
  });
  const knoppen = PERIODE_AANTALLEN.map((n) => {
    const b = h('button', { type: 'button', class: 'tog-btn tog-btn--square' }, String(n));
    b.addEventListener('click', () => {
      if (n === keuze) return;
      keuze = n;
      teken();
      gewijzigd();
    });
    return b;
  });
  const uitleg = el('p', 'inst-row__hint');
  uitleg.id = 'school-periodes-uitleg';
  const blijft = el('p', 'inst-row__hint');
  blijft.id = 'school-periodes-blijft';
  blijft.setAttribute('role', 'status');
  const control = h(
    'div',
    {},
    h(
      'div',
      {
        class: 'btn-toggle-group exam-seg',
        id: 'school-periodes',
        role: 'group',
        'aria-label': 'Aantal periodes',
        'aria-describedby': uitleg.id,
      },
      ...knoppen,
    ),
    uitleg,
    blijft,
  );
  body.append(formRow('Aantal periodes', control));

  const zet = (p: HTMLElement, tekst: string | null) => {
    p.textContent = tekst ?? '';
    p.hidden = !tekst;
  };
  function teken(): void {
    PERIODE_AANTALLEN.forEach((n, i) => {
      const b = knoppen[i]!;
      const reden = verlaagReden(bewaard, n, gebruik ?? null);
      b.disabled = !!reden;
      b.title = reden ?? '';
      b.classList.toggle('tog-btn-disabled', !!reden);
      b.classList.toggle('selected', n === keuze);
      b.setAttribute('aria-pressed', String(n === keuze));
    });
    zet(uitleg, bewaard > 1 && gebruik !== undefined ? laagsteUitleg(bewaard, gebruik) : null);
    zet(blijft, blijftStaan(keuze, gebruik ?? null));
  }
  return {
    card,
    gekozen: () => (keuze === bewaard ? null : keuze),
    toon(school, nu) {
      const was = keuze === bewaard ? null : keuze;
      bewaard = aantalPeriodes(school);
      gebruik = nu;
      keuze = was && !verlaagReden(bewaard, was, gebruik ?? null) ? was : bewaard;
      teken();
    },
  };
}
