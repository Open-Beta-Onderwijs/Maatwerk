// SPDX-License-Identifier: AGPL-3.0-or-later

// The column Onderwerpen of the question table (step M5.8, design spec 4.11): what a question has
// as chips, and the picker for one question or for the chosen ones. Which questions there are and
// what they hold is `toets-edit-vragen.ts`'s.

import type { NumberedQuestion } from '../domain/question-structure';
import type { Exam } from '../domain/types';
import { onModalSync } from '../shell/modals';
import { laadOnderwerpen, type OnderwerpStand } from '../store/onderwerpen';
import { onderwerpChip, tekenChips, wachtChip } from './onderwerp-chips';
import { openOnderwerpKiezer } from './onderwerp-kiezer';

/** Where the exam takes its onderwerpen from. */
export interface OnderwerpBron {
  /** The dialog. */
  in: HTMLElement;
  jaarlagen: readonly string[];
  periode: () => number | null;
  /** The lists of the exam's vakken; read again when a colleague changed one. */
  laad: (ids: readonly string[]) => Promise<OnderwerpStand>;
  /** Calls `fn` when a colleague changed a list or leerlijn. */
  bijWijziging: (fn: () => void) => void;
}

/** The lists for the vakken that are chosen in the toets window. */
export function onderwerpBron(
  dialoog: HTMLElement,
  exam: Exam,
  schooljaar: string,
  nu: { vakken: () => string[]; periode: () => string | number | null | undefined },
): OnderwerpBron {
  const jaarlagen = [String(exam.jaarlaag ?? '')];
  let lijsten: { key: string; stand: Promise<OnderwerpStand> } | null = null;
  return {
    in: dialoog,
    jaarlagen,
    periode: () => Number(nu.periode()) || null,
    laad: (ids) => {
      const vakken = nu.vakken();
      const key = JSON.stringify(vakken);
      if (lijsten?.key !== key) {
        const stand = laadOnderwerpen(
          {
            sectie: exam.subject ?? '',
            vakken,
            schoolsoorten: exam.schoolsoort ?? [],
            jaarlagen,
            schooljaar,
          },
          ids,
        );
        lijsten = { key, stand };
        stand.catch(() => (lijsten = null));
      }
      return lijsten!.stand;
    },
    bijWijziging: (fn) =>
      onModalSync('other', (ev) => {
        if (!/^(eindtermen|leerlijn)\//.test(ev.relPath)) return;
        lijsten = null;
        fn();
      }),
  };
}

export interface OnderwerpKolomOpties {
  vragen: () => readonly NumberedQuestion[];
  rij: (i: number) => HTMLElement | null;
  label: (i: number) => string;
  /** Writes the onderwerpen of question `i` and shows them. */
  zet: (i: number, ids: string[]) => void;
}

export interface OnderwerpKolom {
  /** Shows the onderwerpen of question `i`. */
  teken(i: number): void;
  /** The picker for these questions. */
  kies(anker: HTMLElement, rijen: readonly number[], naam: string): void;
}

const ids = (q: NumberedQuestion): readonly string[] => q.onderwerpen ?? [];

export function wireOnderwerpen(bron: OnderwerpBron, o: OnderwerpKolomOpties): OnderwerpKolom {
  let stand: OnderwerpStand | null = null;
  let fout = false;
  const alleIds = () => o.vragen().flatMap(ids);

  function teken(i: number): void {
    const cel = o.rij(i)?.querySelector<HTMLElement>('.q-ow');
    const q = o.vragen()[i];
    if (!cel || !q) return;
    const label = o.label(i);
    const heeft = ids(q);
    const van = stand;
    const chips = van
      ? van.onderwerpen.koppelingen(heeft).map((k) =>
          onderwerpChip(k, {
            compleet: van.compleet,
            waarvan: ` van vraag ${label}`,
            weg: () =>
              o.zet(
                i,
                ids(o.vragen()[i]!).filter((id) => !k.ids.includes(id)),
              ),
          }),
        )
      : heeft.length
        ? [wachtChip(fout)]
        : [];
    tekenChips(
      cel.querySelector<HTMLElement>('.q-chips')!,
      cel.querySelector<HTMLElement>('.q-ow__plus')!,
      chips,
    );
  }

  let beurt = 0;
  const laad = async (): Promise<OnderwerpStand> => {
    const deze = ++beurt;
    try {
      const nieuw = await bron.laad(alleIds());
      // A colleague's change made it read again meanwhile: that one is drawn.
      if (deze !== beurt) return nieuw;
      fout = false;
      if (nieuw !== stand) {
        stand = nieuw;
        o.vragen().forEach((_, i) => teken(i));
      }
      return nieuw;
    } catch (e) {
      if (deze !== beurt) throw e;
      fout = true;
      o.vragen().forEach((_, i) => teken(i));
      throw e;
    }
  };
  // The names are needed only when something has one.
  if (alleIds().length) void laad().catch(() => {});
  bron.bijWijziging(() => {
    if (stand || alleIds().length) void laad().catch(() => {});
  });

  return {
    teken,
    kies(anker, rijen, naam) {
      // The questions, not their place: a row can move while the lists load.
      const gekozen = rijen.map((i) => o.vragen()[i]!.id);
      const nu = () => {
        const all = o.vragen();
        return all.flatMap((q, i) => (gekozen.includes(q.id) ? [[q, i] as const] : []));
      };
      openOnderwerpKiezer({
        anker,
        in: bron.in,
        naam,
        jaarlagen: bron.jaarlagen,
        periode: bron.periode(),
        zonderVak:
          'Deze toets heeft geen vak of schoolsoort waar onderwerpen bij horen. Kies die eerst bij Gegevens en groepen.',
        laad,
        stand: (k, { onderwerpen }) => {
          const all = nu();
          const n = all.filter(([q]) => onderwerpen.heeft(ids(q), k)).length;
          return n === 0 ? 'uit' : n === all.length ? 'aan' : 'deels';
        },
        zet: (k, aan, { onderwerpen }) => {
          for (const [q, i] of nu())
            if (onderwerpen.heeft(ids(q), k) !== aan)
              o.zet(i, aan ? onderwerpen.erbij(ids(q), k) : onderwerpen.eraf(ids(q), k));
        },
      });
    },
  };
}
