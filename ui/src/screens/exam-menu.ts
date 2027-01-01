// SPDX-License-Identifier: AGPL-3.0-or-later

// The ⋮ menu of an exam card.

import {
  closeCardMenu,
  isCardMenuOpen,
  showCardMenu,
  type MenuItem,
} from '../components/card-menu';
import { openExamModal, deleteExam } from '../modals/toets-edit';
import {
  openBestGradesOverviewModal,
  openResitModal,
  openSummaryEditModal,
} from '../modals/herkansing';
import { openOpdrachtenGenererenModal } from '../modals/opdrachten-genereren';
import { openRapportModal } from '../modals/rapport';
import { rapportLater } from '../utils/beoordeling';
import { examObsIds } from '../domain/opdrachten';
import { isPo } from '../domain/po';
import type { Exam } from '../domain/types';
import { openPoEditModal } from '../modals/po-gegevens';
import { openPoGrading } from '../modals/po-beoordelen';
import { openPoResitModal, openProjectgroepenModal } from '../modals/po-groepen';
import { openPoScoresModal } from '../modals/po-scores';
import { Store } from '../store';
import { ICONS } from '../utils/icons';
import { perfSpan } from '../utils/perf';
import { openExamOverviewModal } from '../modals/exam-overview';
import { openPoOverviewModal } from '../modals/po-overview';
import type { CardKind } from './toetsen/cards';
import { deleteBlockText, type DeleteNoun } from './toetsen/delete-block';
import { prebuildScoreModal } from './scores/build';
import { exportExamScoresCsv, exportPoScoresCsv } from './scores/csv-save';
import { openScoreModal } from './scores/modal';
import { renderToetsenList } from './toetsen';

/** Returns the reason the exam (`noun`) cannot be deleted, or null if it can. */
async function deleteBlockReason(
  examId: string,
  year: string,
  noun: DeleteNoun,
): Promise<string | null> {
  if (Store.examHasResits(examId, year))
    return deleteBlockText(noun, { resits: true, scores: false });
  return deleteBlockText(noun, { resits: false, scores: await Store.examHasScores(examId, year) });
}

/**
 * A PO's menu (spec 4.13): the test's items, Nieuwe poging is a herkansing only, and
 * Projectgroepen. Scores invoeren is the PO's score table (step 23); Rapport the PO rapport
 * (step 24).
 */
async function poMenuItems(examId: string, kind: CardKind, year: string): Promise<MenuItem[]> {
  const summary = kind === 'summary';
  const exam = Store.getExamsSync(year).find((e: Exam) => e.id === examId) as Exam | undefined;
  const items: MenuItem[] = [
    summary
      ? {
          icon: ICONS.scores,
          label: 'Scores invoeren',
          disabled: 'Voer de scores in per poging (origineel of herkansing).',
        }
      : {
          icon: ICONS.scores,
          label: 'Scores invoeren',
          run: () => openPoScoresModal(examId, year, openPoGrading),
        },
    {
      icon: ICONS.overview,
      label: 'Overzicht openen',
      // The Verzamelkaart's is the verzameloverzicht over the attempt that counts (F-32).
      run: () => openPoOverviewModal(examId, year, 'resultaten', 'klas', summary),
    },
    summary
      ? {
          icon: ICONS.rapport,
          label: 'Rapport genereren',
          disabled: 'Genereer het rapport per poging (origineel of herkansing).',
        }
      : {
          icon: ICONS.rapport,
          label: 'Rapport genereren',
          // The PO rapport (step 24): every graded student of the PO.
          run: () => openRapportModal(examId, year),
        },
    {
      icon: ICONS.opdrachten,
      label: 'Opdrachten genereren',
      // The rubric's general and category observaties (step 23).
      disabled: summary
        ? 'Genereer de opdrachten per poging (origineel of herkansing).'
        : exam && examObsIds(exam).length
          ? null
          : 'Er zijn geen observaties gekoppeld aan deze PO of zijn rubric.',
      run: () => openOpdrachtenGenererenModal(examId, year),
    },
    {
      icon: ICONS.download,
      label: 'Scores exporteren naar CSV',
      disabled: summary ? 'Exporteer de scores per poging (origineel of herkansing).' : null,
      run: () => exportPoScoresCsv(examId, year),
    },
    'sep',
  ];
  if (kind !== 'attempt') {
    items.push({
      icon: ICONS.plus,
      label: 'Herkansing toevoegen',
      run: () => openPoResitModal(examId, year),
    });
  }
  if (summary) {
    items.push(
      {
        icon: ICONS.pen,
        label: 'Verzamelkaart bewerken',
        run: () => openSummaryEditModal(examId, year),
      },
      {
        icon: ICONS.trash,
        label: 'PO verwijderen',
        danger: true,
        disabled:
          'Deze PO bestaat uit meerdere pogingen. De individuele pogingen moeten eerst worden verwijderd.',
      },
    );
  } else {
    items.push(
      {
        icon: ICONS.users,
        label: 'Projectgroepen',
        run: () => openProjectgroepenModal(examId, year),
      },
      { icon: ICONS.pen, label: 'PO bewerken', run: () => openPoEditModal(examId, year) },
      {
        icon: ICONS.trash,
        label: 'PO verwijderen',
        danger: true,
        disabled: await deleteBlockReason(examId, year, 'PO'),
        run: () => deleteExam(examId),
      },
    );
  }
  return items;
}

async function buildMenuItems(examId: string, kind: CardKind, year: string): Promise<MenuItem[]> {
  const summary = kind === 'summary';
  const exam = Store.getExamsSync(year).find((e: { id: string }) => e.id === examId);
  if (isPo(exam)) return poMenuItems(examId, kind, year);
  const items: MenuItem[] = [
    summary
      ? {
          icon: ICONS.scores,
          label: 'Scores invoeren',
          disabled: 'Voer de scores in per poging (origineel, inhaal of herkansing).',
        }
      : {
          icon: ICONS.scores,
          label: 'Scores invoeren',
          run: () => openScoreModal(examId, year, { openExamModal, renderToetsenList }),
        },
    {
      icon: ICONS.overview,
      label: 'Overzicht openen',
      // Decision 41: a click on the card opens it too; the Verzamelkaart's is over the best attempts.
      run: () =>
        summary ? openBestGradesOverviewModal(examId, year) : openExamOverviewModal(examId, year),
    },
    summary
      ? {
          icon: ICONS.rapport,
          label: 'Rapport genereren',
          disabled: 'Genereer het rapport per poging (origineel, inhaal of herkansing).',
        }
      : {
          icon: ICONS.rapport,
          label: 'Rapport genereren',
          disabled: rapportLater(exam),
          run: () => openRapportModal(examId, year),
        },
    {
      icon: ICONS.opdrachten,
      label: 'Opdrachten genereren',
      disabled: summary
        ? 'Genereer de opdrachten per poging (origineel, inhaal of herkansing).'
        : (exam?.obs_ids ?? []).length
          ? null
          : 'Er zijn geen observaties gekoppeld aan deze toets.',
      run: () => openOpdrachtenGenererenModal(examId, year),
    },
    {
      icon: ICONS.download,
      label: 'Scores exporteren naar CSV',
      disabled: summary
        ? 'Exporteer de scores per poging (origineel, inhaal of herkansing).'
        : null,
      run: () => exportExamScoresCsv(examId, year),
    },
    'sep',
  ];

  if (kind !== 'attempt') {
    items.push({
      icon: ICONS.plus,
      label: 'Inhaal / herkansing toevoegen',
      run: () => openResitModal(examId, year),
    });
  }

  if (summary) {
    items.push(
      {
        icon: ICONS.pen,
        label: 'Verzamelkaart bewerken',
        run: () => openSummaryEditModal(examId, year),
      },
      {
        icon: ICONS.trash,
        label: 'Toets verwijderen',
        danger: true,
        disabled:
          'Deze toets bestaat uit meerdere pogingen. De individuele pogingen moeten eerst worden verwijderd.',
      },
    );
  } else {
    items.push(
      { icon: ICONS.pen, label: 'Toets bewerken', run: () => openExamModal(examId) },
      {
        icon: ICONS.trash,
        label: 'Toets verwijderen',
        danger: true,
        disabled: await deleteBlockReason(examId, year, 'toets'),
        run: () => deleteExam(examId),
      },
    );
  }
  return items;
}

/**
 * Step 36: a gast keeps what only reads (scores read-only, overview, rapport as a preview);
 * Opdrachten genereren links opdrachten to the test, and everything below the line writes. A
 * gast saves no files: no CSV export either (0.46.3).
 */
function gastItems(items: MenuItem[]): MenuItem[] {
  if (!Store.isGast()) return items;
  const cut = items.indexOf('sep');
  const blocked: Record<string, string> = {
    'Opdrachten genereren': 'Een gast kan geen opdrachten genereren.',
    'Scores exporteren naar CSV': 'Een gast kan geen scores exporteren.',
  };
  return (cut < 0 ? items : items.slice(0, cut)).map((item) =>
    item !== 'sep' && blocked[item.label] ? { ...item, disabled: blocked[item.label]! } : item,
  );
}

export async function toggleExamMenu(btn: HTMLElement, year: string): Promise<void> {
  if (isCardMenuOpen(btn)) {
    closeCardMenu();
    return;
  }
  closeCardMenu();
  const examId = btn.dataset.id ?? '';
  const kind = (btn.dataset.kind ?? 'solo') as CardKind;
  // Most menus lead to "Scores invoeren": build its grids now, out of sight (Step 7c).
  const po = isPo(Store.getExamsSync(year).find((e: { id: string }) => e.id === examId));
  if (kind !== 'summary' && !po) prebuildScoreModal(examId, year);

  const endMenu = perfSpan('menu:exam');
  const items = gastItems(await buildMenuItems(examId, kind, year));
  endMenu();
  await showCardMenu(btn, items);
}
