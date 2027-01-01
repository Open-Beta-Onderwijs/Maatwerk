// SPDX-License-Identifier: AGPL-3.0-or-later

// The numbers of a toets card (spec 4.7) as HTML: the count, the average block and the distribution.
// With two marks the numbers of each fade into each other (M6 decision 63, board 165).

import { tweeKanten } from '../../domain/cards';
import { gradeTextColor } from '../../domain/grade-colors';
import { inkortbaar } from '../../utils/krap';
import { histHtml, niveauHtml, stilleRegel, swapHtml } from '../cards/card-html';
import { miniHistHtml } from '../cards/mini-hist';
import { cardSummary, miniHistogram, type CardGrades, type CardNumbers } from './card-model';

/** What fills `data-count`, `data-avg` and `data-hist`; applying the style data must follow. */
interface CardFill {
  count: string;
  avg: string;
  hist: string;
}

/**
 * `best`: a Verzamelkaart. A mark that nobody has is left out. A diagnostic test counts for nothing:
 * its mean stays grey.
 */
export function cardFill(n: CardNumbers, best: boolean, diagnostic: boolean): CardFill {
  const sum = (l: CardGrades) => cardSummary(l, best);
  const mean = (l: CardGrades) => {
    const s = sum(l);
    const kleur = s.mean === null || diagnostic ? '' : ` data-color="${gradeTextColor(s.mean)}"`;
    return `<span class="tcard-mean"><b${kleur}>${s.meanText}</b>${s.mean === null ? '' : ` ± ${s.sdText}`}</span>`;
  };
  const fails = (l: CardGrades) => inkortbaar(sum(l).failText);
  const hist = (l: CardGrades, label = 'Cijferverdeling') => {
    const { bars, passPct } = miniHistogram(l.grades, l.histogram);
    return histHtml(miniHistHtml(bars, passPct), label);
  };
  const regel = (html: string) =>
    `<span class="tcard-fail kaart-regel" data-krap="0">${html}</span>`;

  const met = n.perNiveau?.filter((l) => l.grades.length) ?? [];
  const twee = tweeKanten(met);
  if (!twee) {
    const een = met[0] ?? n;
    return { count: sum(een).countText, avg: mean(een) + regel(fails(een)), hist: hist(een) };
  }
  const [a, b] = twee;
  const laag = (l: typeof a) => mean(l) + regel(`${niveauHtml(l.niveau)} · ${fails(l)}`);
  return {
    count:
      sum(a).countText === sum(b).countText
        ? sum(a).countText
        : swapHtml(
            sum(a).countText,
            sum(b).countText,
            twee.map((l) => `${l.niveau} ${l.grades.length}`).join(' · '),
          ),
    avg: swapHtml(
      laag(a),
      laag(b),
      twee.map((l) => stilleRegel(l.niveau, mean(l), fails(l))).join(''),
    ),
    hist: swapHtml(
      hist(a, `Cijferverdeling ${a.niveau}`),
      hist(b, `Cijferverdeling ${b.niveau}`),
      '',
    ),
  };
}
