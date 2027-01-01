// SPDX-License-Identifier: AGPL-3.0-or-later

// What the tooltip of a cijferbepaling says (M6 decision 58; docs/notes/M6-tooltips.md): a text and
// three settings on a toets of 20 punten. The grades and the graph come from the grade rules.

import { formatFixed, formatGrade, formatNTerm, formatNumber } from './format';
import { calcGrade, normGraph } from './grades';
import type { Methode } from './norm-keuze';
import type { EenNorm } from './types';

export const VOORBEELD_PUNTEN = 20;
export const VOORBEELD_KOLOMMEN = [5, 10, 15, 20] as const;

interface Voorbeeld {
  uitleg: string;
  normen: readonly EenNorm[];
}

const per = (methode: 'goed' | 'fout'): EenNorm[] =>
  [1.5, 2, 2.5].map((punten) => ({ methode, punten }));

const VOORBEELDEN: Readonly<Record<Methode, Voorbeeld>> = {
  nterm: {
    uitleg: 'Bij 1,0 geeft de helft van de punten een 5,5. Hoger is soepeler, lager is strenger.',
    normen: [0.5, 1, 1.5].map((n_term) => ({ methode: 'nterm', n_term })),
  },
  cesuur: {
    uitleg:
      'Jij kiest welk percentage van de punten welk cijfer geeft. Daaronder en daarboven loopt het cijfer in een rechte lijn, naar 1 en naar 10.',
    normen: [50, 60, 70].map((percentage) => ({ methode: 'cesuur', percentage, cijfer: 5.5 })),
  },
  goed: {
    uitleg:
      'Zoveel punten zijn samen één cijferpunt, geteld vanaf 0. Het laagste cijfer is een 1,0. Het hoogste cijfer kan onder de 10 blijven.',
    normen: per('goed'),
  },
  fout: {
    uitleg:
      'Zoveel gemiste punten kosten één cijferpunt, geteld vanaf 10. Het laagste cijfer kan boven de 1 blijven.',
    normen: per('fout'),
  },
};

const kort = (norm: EenNorm): string => {
  switch (norm.methode) {
    case 'nterm':
      return `N = ${formatFixed(norm.n_term)}`;
    case 'cesuur':
      return `${formatNumber(norm.percentage)}% geeft ${formatNTerm(norm.cijfer)}`;
    default:
      return `${formatNumber(norm.punten)} ${norm.methode}`;
  }
};

export interface VoorbeeldRegel {
  naam: string;
  /** At 5, 10, 15 and 20 punten. */
  cijfers: string[];
  lijn: [punten: number, cijfer: number][];
}

export function normVoorbeeld(methode: Methode): { uitleg: string; regels: VoorbeeldRegel[] } {
  const { uitleg, normen } = VOORBEELDEN[methode];
  return {
    uitleg,
    regels: normen.map((norm) => ({
      naam: kort(norm),
      cijfers: VOORBEELD_KOLOMMEN.map((p) => formatGrade(calcGrade(p, VOORBEELD_PUNTEN, norm))),
      lijn: normGraph(norm, VOORBEELD_PUNTEN),
    })),
  };
}
