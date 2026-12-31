// SPDX-License-Identifier: AGPL-3.0-or-later

// The cijferbepaling in Nieuwe toets, Toets bewerken and Nieuwe poging (M6 decisions 60 and 68; board
// 155 B): the choice, "Eén cijfer" or two marks, and under it a block with a line per norm: its
// fields and what it comes to on this toets.

import { LATER } from '../utils/beoordeling';
import { formatNTerm, formatNumber } from '../domain/format';
import {
  apartNaam,
  marks,
  METHODE_KEUZES,
  type Methode,
  METHODEN,
  NIVEAU_NAAM,
  type NormKeuze,
  normUitleg,
  tiende,
  VELDEN,
  type Waarden,
} from '../domain/norm-keuze';
import type { Niveau } from '../domain/types';
import { esc } from '../utils/html';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import { stepper } from './exam-fields';

// Of two marks the good one still counts (M6 decision 75).
const KAPOT = 'De cijferbepaling van deze toets is beschadigd. Een cijfer kan daardoor ontbreken.';

/** A choice as buttons; `reden` per value: it cannot be chosen, and why. */
export function keuzeKnoppen(
  cls: string,
  naam: string,
  keuzes: readonly (readonly [value: string, label: string])[],
  gekozen: string | null,
  reden: (value: string) => string | null,
): string {
  const knop = ([value, label]: readonly [string, string]) => {
    const waarom = reden(value);
    const aan = value === gekozen;
    return `<button type="button" class="tog-btn tog-btn--control ${cls}${aan ? ' selected' : ''}${waarom ? ' tog-btn-disabled' : ''}" data-v="${esc(value)}" aria-pressed="${aan}"${waarom ? ` title="${esc(waarom)}" disabled` : ''}>${esc(label)}</button>`;
  };
  return `<div class="btn-toggle-group exam-seg" role="group" aria-label="${esc(naam)}">${keuzes.map(knop).join('')}</div>`;
}

/** Where the block comes; `wireNormBlok` fills it. */
export const NORM_BLOK = '<div class="norm-keuze" id="f-norm"></div>';

export interface NormBlokOpties {
  begin: NormKeuze;
  /** The id of the N-term of one mark. */
  nTermId: string;
  /** The new choices can be used (M6 decision 66). */
  open: boolean;
  /** The two marks that the toets can have now; null: one. */
  niveaus: () => [Niveau, Niveau] | null;
  /** The normal points; null while the questions are not there. */
  punten: () => number | null;
  /**
   * "Apart" as long as nobody chose (decision 68): a mixed class among the groepen. Absent: the
   * choice stays as it is.
   */
  volgt?: () => boolean;
  /** `volgt` no longer applies: back from step 2 after a choice. */
  gekozen?: boolean;
  onChange?: () => void;
}

export interface NormBlokControls {
  read(): NormKeuze;
  /** Draws again after a change of the points, the levels or the groepen. */
  refresh(): void;
  /** Whether the number of marks was chosen by hand. */
  gekozen(): boolean;
}

export function wireNormBlok(root: ParentNode, o: NormBlokOpties): NormBlokControls {
  const blok = root.querySelector<HTMLElement>('#f-norm')!;
  let keuze = structuredClone(o.begin);
  let zelf = !o.volgt || !!o.gekozen;
  // A new cijferbepaling in the file while the choices are closed: shown, and it stays as it is.
  const vast = !o.open && (keuze.methode !== 'nterm' || !!keuze.apart);

  /** The cijferbepalingen of which the values were seen; another starts from the points of now. */
  const gezien = new Set([keuze.methode]);

  const zetApart = (twee: [Niveau, Niveau] | null) => {
    for (const n of twee ?? []) keuze.per[n] ??= { ...keuze.een };
    keuze = { ...keuze, apart: twee };
  };

  /** Only in Nieuwe toets: the levels and groepen of another toets do not change the choice. */
  const volg = () => {
    if (!o.volgt || vast) return;
    const kan = o.niveaus();
    const apart = zelf ? !!keuze.apart : o.open && o.volgt();
    zetApart(apart ? kan : null);
  };

  const regel = (niveau: Niveau | null, waarden: Waarden) =>
    VELDEN[keuze.methode!]
      .map(({ waarde, voor, naam = METHODEN[keuze.methode!], ...maten }) => {
        const value = waarden[waarde];
        const id =
          waarde === 'n_term' && !niveau ? o.nTermId : `f-norm-${niveau ?? 'een'}-${waarde}`;
        const veld = stepper(id, {
          ...maten,
          value,
          shown: maten.step < 1 ? formatNTerm(value) : formatNumber(value),
          label: niveau ? `${NIVEAU_NAAM[niveau]} ${naam}` : naam,
          disabled: vast,
        });
        return `<span class="norm-blok__veld" data-waarde="${waarde}">${voor ? `<span class="muted">${voor}</span>` : ''}${veld}</span>`;
      })
      .join('');

  let getekend = '';
  const stand = () => JSON.stringify([keuze.apart, o.niveaus()]);

  function teken(): void {
    getekend = stand();
    const kan = keuze.apart ?? o.niveaus();
    const dicht = (nu: boolean) => ((o.open && !vast) || nu ? null : LATER);
    const lijnen = !keuze.methode
      ? `<p class="norm-blok__uit">${KAPOT}${vast ? '' : ' Kies hierboven opnieuw.'}</p>`
      : marks(keuze)
          .map(
            ({ niveau }) => `<div class="norm-blok__lijn" data-niveau="${niveau ?? ''}">
          ${niveau ? `<b class="norm-blok__niveau">${NIVEAU_NAAM[niveau]}</b>` : ''}
          ${regel(niveau, niveau ? keuze.per[niveau]! : keuze.een)}
          <span class="norm-blok__uit" aria-live="polite"></span>
        </div>`,
          )
          .join('');
    blok.innerHTML = `<div class="form-row exam-gegevens__rij">
        <div class="norm-veld form-group">
          <label>Cijferbepaling</label>
          ${keuzeKnoppen(
            'methode-btn',
            'Cijferbepaling',
            METHODE_KEUZES.map((m) => [m, METHODEN[m]] as const),
            keuze.methode,
            (m) => dicht(m === keuze.methode),
          )}
        </div>
        ${
          kan && keuze.methode
            ? `<div class="norm-veld form-group">
          <label>Cijfers</label>
          ${keuzeKnoppen(
            'cijfers-btn',
            'Cijfers',
            [
              ['een', 'Eén cijfer'],
              ['apart', apartNaam(kan)],
            ],
            keuze.apart ? 'apart' : 'een',
            (v) => dicht((v === 'apart') === !!keuze.apart),
          )}
        </div>`
            : ''
        }
      </div>
      <div class="norm-blok" role="group" aria-label="Norm"${vast ? ` title="${LATER}"` : ''}>${lijnen}</div>`;
    wireSpinners(blok);
    uitleg();
  }

  /** The texts after the fields, without drawing these again. */
  function uitleg(): void {
    const punten = o.punten();
    const uit = blok.querySelectorAll<HTMLElement>('.norm-blok__lijn .norm-blok__uit');
    marks(keuze).forEach(({ norm }, i) => {
      const tekst = normUitleg(norm, punten);
      if (uit[i] && uit[i].textContent !== tekst) uit[i].textContent = tekst;
    });
  }

  /** Takes over what the fields hold now. */
  const lees = () => {
    blok.querySelectorAll<HTMLElement>('.norm-blok__lijn').forEach((lijn) => {
      const niveau = lijn.dataset.niveau as Niveau | '';
      const waarden = niveau ? keuze.per[niveau]! : keuze.een;
      lijn.querySelectorAll<HTMLElement>('[data-waarde]').forEach((veld) => {
        const v = spinnerValue(veld.querySelector<HTMLElement>('.num-spinner'));
        if (!Number.isNaN(v)) waarden[veld.dataset.waarde as keyof Waarden] = v;
      });
    });
  };

  blok.addEventListener('click', (e) => {
    const knop = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!knop || knop.disabled) return;
    const v = knop.dataset.v;
    const cls = knop.classList.contains('methode-btn') ? '.methode-btn' : '.cijfers-btn';
    if (v === undefined || knop.classList.contains('selected')) return gewijzigd();
    if (cls === '.methode-btn') {
      const methode = v as Methode;
      if (!gezien.has(methode) && (methode === 'goed' || methode === 'fout'))
        for (const w of [keuze.een, ...Object.values(keuze.per)]) w[methode] = tiende(o.punten());
      gezien.add(methode);
      keuze = { ...keuze, methode };
    } else {
      zelf = true;
      zetApart(v === 'apart' ? o.niveaus() : null);
    }
    teken();
    blok.querySelector<HTMLElement>(`${cls}[data-v="${v}"]`)?.focus();
    o.onChange?.();
  });
  for (const type of ['change', 'keyup']) blok.addEventListener(type, () => gewijzigd());
  function gewijzigd(): void {
    lees();
    uitleg();
    o.onChange?.();
  }

  volg();
  teken();
  return {
    read: () => structuredClone(keuze),
    refresh: () => {
      volg();
      if (stand() === getekend) uitleg();
      else teken();
    },
    gekozen: () => zelf,
  };
}
