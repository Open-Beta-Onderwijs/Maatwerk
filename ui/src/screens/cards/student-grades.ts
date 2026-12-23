// SPDX-License-Identifier: AGPL-3.0-or-later

// Fills the grade part of the student cards (F-07) after the cards are on
// screen: the numbers come from Rust in one call per year and vak (step 38,
// services/vak-numbers.ts); the cards are filled in ~8 ms slices so the list
// stays responsive. Cards added later (idle slices) get their numbers as they
// appear.

import { studentCard } from '../../domain/cards';
import type { Exam } from '../../domain/types';
import { applyStyleData } from '../../utils/style-data';
import { vakNumbers } from '../../services/vak-numbers';
import { yieldSlice } from '../../utils/idle';
import { Store } from '../../store';
import { perfSpan } from '../../utils/perf';
import { studentGradesHtml } from './card-html';
import { startSwapClock } from './swap-clock';

export interface GradeFill {
  /** A card element was added: fill it if its numbers are known. */
  show(card: HTMLElement): void;
  cancel(): void;
}

/** A card: a student, and the vak of the group it stands under (null: every exam). */
export interface GradeCard {
  id: string;
  vak: string | null;
}

/** `data-card-grades` of the card's slot; a student has a card per group. */
export const gradeKey = ({ id, vak }: GradeCard): string => `${id}|${vak ?? ''}`;

/**
 * Card numbers already computed, per data generation (Store.generation: any change to cached
 * data starts a new one), so a search keystroke or a filter change shows them at once instead
 * of blank cards while they are computed again (review 26-28 M2).
 */
const cache = { generation: -1, html: new Map<string, string>() };

function cached(): Map<string, string> {
  const gen = Store.generation() as number;
  if (cache.generation !== gen) {
    cache.generation = gen;
    cache.html = new Map();
  }
  return cache.html;
}

export function fillStudentGrades(
  container: HTMLElement,
  cards: readonly GradeCard[],
  year: string,
): GradeFill {
  const html = new Map<string, string>();
  let cancelled = false;
  // The "laatste / SE" swap of years 4-6: one clock for every card (swap-clock.ts).
  startSwapClock();

  const fill = (slot: HTMLElement, value: string) => {
    slot.innerHTML = value;
    applyStyleData(slot);
  };
  // Also two cards with the same numbers: a student in a class and a cluster of one vak.
  const put = (key: string) => {
    const value = html.get(key)!;
    container
      .querySelectorAll<HTMLElement>(`[data-card-grades="${CSS.escape(key)}"]`)
      .forEach((slot) => fill(slot, value));
  };

  async function run(): Promise<void> {
    const subject = Store.getActiveSubject() as string | null;
    if (!subject) return;
    const known = cached();
    const keyOf = (key: string) => `${year}|${subject}|${key}`;
    const byKey = new Map(cards.map((c) => [gradeKey(c), c]));
    const todo = [...byKey].filter(([key]) => {
      const hit = known.get(keyOf(key));
      if (hit === undefined) return true;
      html.set(key, hit);
      put(key);
      return false;
    });
    if (!todo.length) return;
    const end = perfSpan('leerlingen:grades');
    // The exams name the bars; the numbers are the core's.
    await (Store.loadYear(year, subject) as Promise<void>).catch(() => {});
    const generation = Store.generation() as number;
    const numbers = await vakNumbers(year, subject, generation);
    if (cancelled) return;
    const exams = Store.getExamsSync(year, subject) as Exam[];
    // Slices of ~8 ms (yieldSlice, step 38.6) instead of fixed batches of 40 per frame.
    for (const [key, { id, vak }] of todo) {
      await yieldSlice();
      if (cancelled) return;
      const value = studentGradesHtml(studentCard(numbers, id, vak, exams));
      html.set(key, value);
      // Numbers of an older generation are shown until the refresh, never cached as current
      // ones: the next render asks Rust again (review 38 M1).
      if (Store.generation() === generation) cached().set(keyOf(key), value);
      put(key);
    }
    end();
  }

  run().catch((e) => console.warn('[leerlingen] cijfers', e));
  return {
    show(card) {
      const slot = card.querySelector<HTMLElement>('[data-card-grades]');
      const value = html.get(slot?.dataset.cardGrades ?? '');
      if (slot && value !== undefined) fill(slot, value);
    },
    cancel() {
      cancelled = true;
    },
  };
}
