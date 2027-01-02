// SPDX-License-Identifier: AGPL-3.0-or-later

// Profile, tab Analyse (spec 4.15.2, board 44). "RTTI-scores per toets" for a school year or the
// examendossier: an RTTI card per graded attempt (PO's left out, with a note; B15: every
// attempt, the SE filter takes resits of PTA tests too) and a "Gemiddeld" card with an accent
// border, pooled over the attempts that count (decision 7). "Observaties per schooljaar": a table
// observatie × schooljaar with heat cells "n×" and Totaal.

import { isPo } from '../../domain/po';
import { niveausOf, type TaxonomieMetNiveaus } from '../../domain/grades';
import { TAXONOMIEEN, taxonomieVan, type TaxonomieKeuze } from '../../domain/taxonomie';
import { isTotalExam } from '../../domain/total-exam';
import { niveauPercents, percentsOf, pooledNiveaus, rttiGemHistory } from '../../domain/statistics';
import type { Observatie } from '../../domain/types';
import { examBadgeHtml, heatTint, NOTE_ICON } from '../../overview/common';
import { rttiCardHtml } from '../../overview/rtti-card';
import { rttiLegendHtml } from '../../overview/rtti-line';
import { taxonomieAantallen, taxonomieWisselHtml } from '../../overview/wissel';
import { esc } from '../../utils/html';
import { attemptCode } from '../../domain/exam-info';
import type { ProfileData, ProfileTest } from './data';
import { byObsName } from '../../overview/obs-bars';

/**
 * The attempts of a school year, or of the examendossier (`se`): by their own type, as the card
 * "Gemiddeld". `seAttempts` goes by the original; a resit gets the type of its original, so only
 * older files can differ.
 */
function rttiTests(d: ProfileData, key: string): ProfileTest[] {
  return d.attempts.filter((t) =>
    key === 'se' ? t.exam.type === 'pta' : t.exam.academic_year === key,
  );
}

const metNiveausVan = (t: ProfileTest): boolean => !isPo(t.exam) && !isTotalExam(t.exam);

/** The taxonomie of the cards: what the teacher chose when the selection has it, else the first of the switch. */
export function gekozenTaxonomie(
  d: ProfileData,
  key: string,
  voorop: TaxonomieKeuze,
  gekozen: TaxonomieMetNiveaus | null,
): TaxonomieMetNiveaus {
  const aantallen = taxonomieAantallen(
    rttiTests(d, key).map((t) => t.exam),
    voorop,
  );
  return (
    aantallen.find((a) => a.taxonomie === gekozen)?.taxonomie ??
    aantallen[0]?.taxonomie ??
    (voorop === 'geen' ? 'rtti' : voorop)
  );
}

/**
 * The cards of one taxonomie; with toetsen of more a switch, as levels of two are never in one average (M6
 * decision 53).
 */
export function rttiCardsHtml(
  d: ProfileData,
  key: string,
  yearLabel: (yr: string) => string,
  voorop: TaxonomieKeuze = 'rtti',
  taxonomie = gekozenTaxonomie(d, key, voorop, null),
): string {
  const { naam } = TAXONOMIEEN[taxonomie];
  const tests = rttiTests(d, key);
  const pos = tests.filter((t) => isPo(t.exam));
  // "Alleen puntentotaal" exams have no RTTI either (decision 99): left out, with a note.
  const totals = tests.filter((t) => !isPo(t.exam) && isTotalExam(t.exam));
  const eigen = tests.filter((t) => metNiveausVan(t) && taxonomieVan(t.exam) === taxonomie);
  const geen = tests.filter((t) => metNiveausVan(t) && taxonomieVan(t.exam) === 'geen');
  const gem = niveauPercents(pooledNiveaus(rttiGemHistory(d.history, key)), taxonomie);
  const cards = eigen
    .map((t) =>
      rttiCardHtml({
        leadHtml: examBadgeHtml(t.exam),
        title: t.exam.title ?? '',
        pcts: percentsOf(niveausOf(t.res), taxonomie),
        taxonomie,
      }),
    )
    .join('');
  const avgTitle = `Gemiddeld ${key === 'se' ? 'examendossier' : yearLabel(key)}`;
  const avg = eigen.length
    ? rttiCardHtml({ title: avgTitle, pcts: gem, taxonomie, className: 'pf-rcard--avg' })
    : '';
  const names = (list: ProfileTest[]) =>
    list.map((t) => `${attemptCode(t.exam)} ${t.exam.title ?? ''}`.trim()).join(', ');
  const parts: string[] = [];
  if (pos.length)
    parts.push(
      names(pos) +
        (pos.length === 1
          ? ` is een praktische opdracht en heeft geen ${naam}-verdeling; die staat niet in deze grafiek.`
          : ` zijn praktische opdrachten en hebben geen ${naam}-verdeling; die staan niet in deze grafiek.`),
    );
  if (totals.length)
    parts.push(
      names(totals) +
        (totals.length === 1
          ? ` is een toets met alleen een puntentotaal en heeft geen ${naam}-verdeling; die staat niet in deze grafiek.`
          : ` zijn toetsen met alleen een puntentotaal en hebben geen ${naam}-verdeling; die staan niet in deze grafiek.`),
    );
  if (geen.length)
    parts.push(`${names(geen)} ${geen.length === 1 ? 'heeft' : 'hebben'} geen taxonomie.`);
  const note = parts.length
    ? `<div class="ov-note">${NOTE_ICON}<span>${esc(parts.join(' '))}</span></div>`
    : '';
  if (!eigen.length)
    return `<p class="hint ov-empty">Geen toetsen met ${naam}-scores in deze selectie.</p>${note}`;
  const wissel = taxonomieWisselHtml(
    taxonomieAantallen(
      tests.map((t) => t.exam),
      voorop,
    ),
    taxonomie,
    'Het gemiddelde telt alleen de toetsen met deze taxonomie.',
  );
  return `${wissel}${rttiLegendHtml(taxonomie)}<div class="ov-grid pf-rgrid">${cards}${avg}</div>${note}`;
}

export function obsTableHtml(d: ProfileData, yearLabel: (yr: string) => string): string {
  const byId = new Map(d.observaties.map((o) => [o.id, o]));
  const ids = [...new Set(d.years.flatMap((yr) => Object.keys(d.obsPerYear[yr] ?? {})))];
  const rows = ids
    .map((id) => byId.get(id))
    .filter((o): o is Observatie => !!o)
    .sort(byObsName);
  if (!rows.length) return '<p class="hint ov-empty">Nog geen observaties.</p>';
  const max = Math.max(
    1,
    ...rows.flatMap((o) => d.years.map((yr) => d.obsPerYear[yr]?.[o.id] ?? 0)),
  );
  const head =
    `<tr><th class="ov-heat__name">Observatie</th>` +
    d.years.map((yr) => `<th>${esc(yearLabel(yr))}</th>`).join('') +
    `<th class="ov-heat__tot-th">Totaal</th></tr>`;
  const body = rows
    .map((o) => {
      let total = 0;
      const cells = d.years
        .map((yr) => {
          const n = d.obsPerYear[yr]?.[o.id] ?? 0;
          total += n;
          if (!n) return `<td><span class="ov-heat__cell ov-heat__cell--none">—</span></td>`;
          const k = n / max;
          const pct = heatTint(k);
          return `<td><span class="ov-heat__cell${k > 0.55 ? ' ov-heat__cell--strong' : ''}" data-bg="color-mix(in srgb, var(--accent) ${pct}%, transparent)">${n}×</span></td>`;
        })
        .join('');
      return (
        `<tr><td class="ov-heat__name"><span class="ov-name"><span class="ov-obs__icon" aria-hidden="true">${esc(o.icon ?? '')}</span>${esc(o.naam ?? '')}</span></td>` +
        `${cells}<td class="ov-heat__tot">${total}</td></tr>`
      );
    })
    .join('');
  return `<table class="ov-heat"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}
