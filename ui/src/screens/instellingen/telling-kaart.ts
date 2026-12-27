// SPDX-License-Identifier: AGPL-3.0-or-later

// The card "Toetsvragen met meer onderwerpen" of Instellingen › Eindtermen (step M5.9, board 139; M5
// decision 51): how a question with several onderwerpen counts in the results per onderwerp. For the
// whole sectie, saved at once. Its example is calculated, so it cannot say something else than the
// Toetsoverzicht.

import { reportSave } from '../../components/button';
import { TELLING_NAAM } from '../../domain/onderwerp-resultaten';
import { topicResults, type Telling, type TopicLinks } from '../../domain/statistics';
import { toast } from '../../shell/toast';
import { h } from '../../utils/dom';
import { settingsCard } from './card';

const UITLEG: Record<Telling, string> = {
  verdeeld: 'Een vraag van 4 punten met 2 onderwerpen telt bij elk onderwerp voor 2 punten.',
  vol: 'Een vraag van 4 punten met 2 onderwerpen telt bij elk onderwerp voor 4 punten.',
};

const link = (item: string) => ({ vak: '', item, totals: [] });
const VOORBEELD: TopicLinks = {
  '1': [link('Kettingregel'), link('Raaklijnen')],
  '2': [link('Kettingregel')],
};

/** `Kettingregel 75%, Raaklijnen 50%`. */
export function voorbeeld(telling: Telling): string {
  const { students } = topicResults(
    {
      id: 'voorbeeld',
      questions: [
        { id: '1', max_points: 4, rtti: 'R' },
        { id: '2', max_points: 2, rtti: 'R' },
      ],
    },
    [VOORBEELD],
    [{ questionScores: { '1': 2, '2': 2 }, links: 0 }],
    [],
    telling,
  );
  return Object.entries(students[0]!.items)
    .map(([naam, { pct }]) => `${naam} ${pct}%`)
    .join(', ');
}

export function tellingKaart(
  nu: Telling,
  mag: boolean,
  bewaar: (t: Telling) => Promise<void>,
): HTMLElement {
  const { card, body } = settingsCard({ title: 'Toetsvragen met meer onderwerpen' });
  let bewaard = nu;
  const keuzes = (['verdeeld', 'vol'] as const).map((t) => {
    const radio = h('input', {
      type: 'radio',
      name: 'onderwerp-telling',
      value: t,
      'data-f': `telling:${t}`,
      'data-no-dirty': '',
    });
    radio.checked = t === nu;
    radio.disabled = !mag;
    radio.addEventListener('change', () => {
      // One save at a time: a second choice would cross the first.
      const zet = (bezig: boolean) => {
        for (const k of keuzes) k.radio.disabled = bezig;
      };
      zet(true);
      void bewaar(t)
        .then(
          () => {
            bewaard = t;
            zet(false);
            toast(`${TELLING_NAAM[t]} opgeslagen.`, 'success');
          },
          (e: unknown) => {
            for (const k of keuzes) k.radio.checked = k.t === bewaard;
            zet(false);
            reportSave(e);
          },
        )
        .finally(() => {
          // A disabled radio loses the focus.
          if (document.activeElement === document.body) radio.focus();
        });
    });
    const label = h(
      'label',
      { class: 'et-telling' },
      radio,
      h(
        'span',
        { class: 'et-telling__tekst' },
        h('b', {}, TELLING_NAAM[t]),
        h('span', {}, UITLEG[t]),
        h('span', {}, `In het voorbeeld: ${voorbeeld(t)}.`),
      ),
    );
    return { t, radio, label };
  });
  body.append(
    h(
      'div',
      {
        class: 'et-tellingen',
        role: 'radiogroup',
        'aria-label': 'Toetsvragen met meer onderwerpen',
      },
      ...keuzes.map((k) => k.label),
    ),
    h(
      'p',
      { class: 'inst-row__hint' },
      'Voorbeeld: vraag 1 (4 punten) gaat over Kettingregel en Raaklijnen, vraag 2 (2 punten) alleen over ' +
        'Kettingregel. Een leerling heeft op beide vragen 2 punten.',
    ),
    h(
      'p',
      { class: 'inst-row__hint' },
      'Geldt voor alle vakken van de sectie en direct ook voor eerdere toetsen. Cijfers veranderen niet.',
    ),
  );
  return card;
}
