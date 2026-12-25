// SPDX-License-Identifier: AGPL-3.0-or-later

// "Eigen vak toevoegen" and Bewerken of any vak (Instellingen › Vakken, board 111 A). The name and
// code of a vak from the vakcodetabel are fixed (M3 decision 91), the code and sectie of a vak in
// use too (M3 decision 70). Saves at once; new toetsnummers are confirmed first (toetsnummers.ts).

import { badgeHalves } from '../components/test-badge';
import { chipGroup } from '../components/chips';
import { openDialog, type Dialog } from '../components/dialog';
import { reportSave } from '../components/button';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import type { Vak } from '../domain/types';
import {
  codesText,
  inGebruik,
  codeSlot,
  MAX_EIGEN_CODE,
  isSlug,
  lastJaarlaag,
  letterClash,
  offeredSoorten,
  placeVak,
  renameVak,
  slug,
  voorbeeldNummers,
  type SchoolUsage,
  type VakCatalogue,
} from '../domain/vak-catalogue';
import { sectieKeys, sectieNaam, sectieOf, vakNaam } from '../domain/vakken';
import { formRow } from '../screens/instellingen/card';
import { toast } from '../shell/toast';
import type { School } from '../store';
import { h } from '../utils/dom';
import { saveSchool } from './toetsnummers';

const JAARLAGEN = ['1', '2', '3', '4', '5', '6'];

export interface VakModalOptions {
  /** The vak to edit; absent: a new own vak. */
  key?: string;
  /** The sectie to put a vak without one in (Secties › Vak toevoegen). */
  sectie?: string;
  school: School;
  /** Null: a file could not be read; then what depends on the use is locked. */
  usage: SchoolUsage | null;
  catalogue: VakCatalogue;
  onSaved: () => unknown;
}

/** The names in a CSV import: removable chips and a field that adds one with Enter or a comma. */
function csvNames(start: readonly string[]): { element: HTMLElement; read(): string[] } {
  const names = [...start];
  const element = h('div', { class: 'csv-names', id: 'vak-csv' });
  const input = h('input', { type: 'text', 'aria-label': 'Naam toevoegen', placeholder: '+ naam' });
  const add = () => {
    for (const n of input.value.split(/[,;]/).map((s) => s.trim().toLowerCase()))
      if (n && !names.includes(n)) names.push(n);
    input.value = '';
  };
  const draw = () =>
    element.replaceChildren(
      ...names.map((n) =>
        h(
          'span',
          { class: 'csv-names__chip' },
          n,
          h(
            'button',
            {
              type: 'button',
              'aria-label': `${n} verwijderen`,
              onclick: () => {
                names.splice(names.indexOf(n), 1);
                draw();
                input.focus();
              },
            },
            '✕',
          ),
        ),
      ),
      input,
    );
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ',') return;
    e.preventDefault();
    add();
    draw();
    input.focus();
  });
  draw();
  return {
    element,
    read() {
      add();
      return names;
    },
  };
}

export function openVakModal(o: VakModalOptions): void {
  const { key, school, usage, catalogue, onSaved } = o;
  const old = key === undefined ? undefined : school.vakken?.[key];
  const own = !old?.codes?.havoVwo && !old?.codes?.vmbo;
  const used = key !== undefined && (!usage || inGebruik(usage.vakken[key]));
  const uitleg = key === undefined || !usage ? null : codeSlot(usage.vakken[key], old);
  const vast = usage
    ? 'Ligt vast: het vak is in gebruik.'
    : 'Ligt vast: Maatwerk kan nu niet nagaan of het vak in gebruik is.';
  const sectieNow = key === undefined ? undefined : sectieOf(key, school);

  const naam = h('input', { type: 'text', id: 'vak-naam', value: old?.naam ?? '', disabled: !own });
  const code = h('input', {
    type: 'text',
    id: 'vak-code',
    value: own ? (key ?? '').replace(/^x-/, '') : codesText(key!, old!),
    disabled: !own || used || !!uitleg,
    autocomplete: 'off',
  });
  const codeField = own
    ? h(
        'span',
        { class: 'unit-input vak-code' },
        h('span', { class: 'unit-input__unit' }, 'x-'),
        code,
      )
    : code;

  const sectie = h(
    'select',
    { id: 'vak-sectie', disabled: used && !!sectieNow },
    h('option', { value: '' }, 'Nog geen sectie'),
    ...sectieKeys(school).map((s) => h('option', { value: s }, sectieNaam(s, school))),
  );
  sectie.value = sectieNow ?? o.sectie ?? '';

  // The schoolsoorten of the school that have one of the vak's codes, and those it has now.
  const rows = [
    catalogue.havoVwo.find((v) => v.code === old?.codes?.havoVwo),
    catalogue.vmbo.find((v) => v.code === old?.codes?.vmbo),
  ].flatMap((v) => (v ? [v] : []));
  const schoolSoorten = school.schoolsoort?.length ? school.schoolsoort : [...SCHOOLSOORTEN];
  const offered = own ? schoolSoorten : rows.flatMap((v) => offeredSoorten(v, schoolSoorten));
  const soorten = chipGroup({
    id: 'vak-schoolsoorten',
    label: 'Schoolsoorten',
    chips: SCHOOLSOORTEN.filter((s) => offered.includes(s) || old?.schoolsoorten.includes(s)).map(
      (s) => ({ value: s, label: s }),
    ),
    on: old?.schoolsoorten ?? [],
    onChange: () => update(),
  });
  const jaarlaagChips = () => {
    const last = Math.max(0, ...soorten.read().map(lastJaarlaag)) || 6;
    return JAARLAGEN.map((j) => ({
      value: j,
      label: j,
      blocked: Number(j) > last ? 'Deze jaarlaag bestaat niet op de gekozen schoolsoorten' : null,
    }));
  };
  const jaarlagen = chipGroup({
    id: 'vak-jaarlagen',
    label: 'Jaarlagen',
    chips: jaarlaagChips(),
    on: old?.jaarlagen ?? [],
    square: true,
    onChange: () => update(),
  });
  const letter = h('input', {
    type: 'text',
    id: 'vak-letter',
    class: 'u-uppercase',
    maxlength: 1,
    placeholder: 'geen',
    value: old?.letter ?? '',
    autocomplete: 'off',
  });
  const csv = csvNames(old?.csv ?? []);
  const nummers = h('div', { class: 'vak-voorbeeld', hidden: true });
  const problem = h('p', { class: 'pin-error', id: 'vak-problem', role: 'alert', hidden: true });

  const newKey = () => (own ? `x-${code.value.trim().toLowerCase()}` : key!);
  const read = (): Vak => {
    const l = letter.value.trim().toUpperCase();
    const vak: Vak = {
      ...old,
      naam: naam.value.trim(),
      jaarlagen: jaarlagen.read().filter((j) => !jaarlaagChips()[Number(j) - 1]!.blocked),
      schoolsoorten: soorten.read(),
      csv: csv.read(),
    };
    if (l) vak.letter = l;
    else delete vak.letter;
    return vak;
  };
  /** `s` with the vak as the form has it. */
  const applied = (s: School, vak: Vak): School => {
    const to = newKey();
    if (key !== undefined && !s.vakken?.[key])
      throw new Error('Dit vak is intussen door iemand anders verwijderd.');
    if (to !== key && s.vakken?.[to]) throw new Error(`De code ${to} is al in gebruik.`);
    const base = key === undefined ? s : renameVak(s, key, to);
    return placeVak({ ...base, vakken: { ...base.vakken, [to]: vak } }, to, sectie.value || null);
  };
  /** What is wrong with the form, and where. */
  const check = (vak: Vak): [string, HTMLElement] | null => {
    if (!vak.naam) return ['Vul een naam in.', naam];
    if (own && !isSlug(newKey().slice(2)))
      return ['Vul een code in met kleine letters en cijfers.', code];
    if (newKey() !== key && newKey().length > MAX_EIGEN_CODE)
      return [`Kies een kortere code: hoogstens ${MAX_EIGEN_CODE - 2} tekens na x-.`, code];
    if (newKey() !== key && school.vakken?.[newKey()])
      return [`De code ${newKey()} is al van ${vakNaam(newKey(), school)}.`, code];
    if (!vak.schoolsoorten.length) return ['Kies minstens één schoolsoort.', soorten.element];
    if (!vak.jaarlagen.length) return ['Kies minstens één jaarlaag.', jaarlagen.element];
    if (vak.letter && !/^[A-Z]$/.test(vak.letter))
      return ['De badgeletter is een letter van A tot en met Z.', letter];
    const clash = sectie.value ? letterClash(school, sectie.value, key ?? '', vak) : null;
    if (clash)
      return [
        clash.same
          ? `${clash.naam} heeft in dezelfde jaarlagen al badgeletter ${vak.letter}.`
          : `Kies een badgeletter: ${clash.naam} zit in dezelfde jaarlagen en heeft er ook geen.`,
        letter,
      ];
    return null;
  };
  const showProblem = (text: string) => {
    problem.textContent = text;
    problem.hidden = !text;
  };
  const update = () => {
    jaarlagen.set(jaarlaagChips());
    showProblem('');
    // What the form would give, on the school the page showed.
    const vak = { ...(old ?? {}), naam: 'x', csv: [], letter: letter.value.trim().toUpperCase() };
    let badges: string[] = [];
    if (sectie.value && isSlug(newKey().replace(/^x-/, '')))
      try {
        const next = applied(school, {
          ...vak,
          jaarlagen: jaarlagen.read(),
          schoolsoorten: soorten.read(),
        });
        badges = voorbeeldNummers(next, newKey());
      } catch {
        // A code that is taken: `check` says so at Opslaan.
      }
    nummers.hidden = !badges.length;
    nummers.replaceChildren(
      h('span', {}, 'Zo zien toetsnummers eruit:'),
      ...badges.map((b) => {
        const [pre, post] = badgeHalves(b);
        return h(
          'span',
          { class: 'test-badge' },
          h('span', { class: 'test-badge__pre' }, pre),
          post,
        );
      }),
    );
  };

  // The code follows the name until it is typed.
  let typed = key !== undefined;
  code.addEventListener('input', () => {
    typed = true;
    update();
  });
  naam.addEventListener('input', () => {
    if (!typed) code.value = slug(naam.value).replace(/-/g, '');
    update();
  });
  sectie.addEventListener('change', update);
  letter.addEventListener('input', update);
  update();

  const rowOf = (label: string, control: HTMLElement, forId?: string, hint?: string) =>
    formRow(label, control, { ...(forId ? { forId } : {}), ...(hint ? { hint } : {}) });
  const body = h(
    'div',
    { class: 'vak-form' },
    h(
      'p',
      { class: 'inst-card__line' },
      own
        ? 'Voor een vak zonder wettelijke code, zoals een onderbouwvak. Toetsen, groepen, observaties en opdrachten kunnen het vak daarna gebruiken.'
        : 'Naam en vakcode komen uit de vakcodetabel en liggen vast.',
    ),
    rowOf('Naam', naam, 'vak-naam'),
    rowOf(
      own ? 'Code' : 'Vakcode',
      codeField,
      'vak-code',
      !own
        ? undefined
        : used
          ? vast
          : uitleg
            ? `Ligt vast. ${uitleg}`
            : 'Kleine letters en cijfers. Ligt vast zodra het vak in gebruik is.',
    ),
    rowOf('Sectie', sectie, 'vak-sectie', used && sectieNow ? vast : undefined),
    rowOf('Jaarlagen', jaarlagen.element),
    rowOf('Schoolsoorten', soorten.element),
    rowOf(
      'Badgeletter',
      letter,
      'vak-letter',
      'Alleen nodig als de sectie in dezelfde jaarlagen meer vakken heeft (wiskunde A tot en met D: A, B, C, D).',
    ),
    rowOf('Namen in CSV', csv.element),
    nummers,
    problem,
  );

  const save = async (d: Dialog) => {
    const vak = read();
    const wrong = check(vak);
    if (wrong) {
      showProblem(wrong[0]);
      (wrong[1].matches('input') ? wrong[1] : wrong[1].querySelector('button'))?.focus();
      return;
    }
    try {
      if (!(await saveSchool((s) => applied(s, vak)))) return;
    } catch (e) {
      reportSave(e);
      return;
    }
    d.close();
    toast(key === undefined ? `${vak.naam} toegevoegd.` : `${vak.naam} opgeslagen.`, 'success');
    await onSaved();
  };
  const snapshot = () =>
    JSON.stringify([
      naam.value,
      code.value,
      sectie.value,
      letter.value,
      jaarlagen.read(),
      soorten.read(),
      csv.element.textContent,
      csv.element.querySelector('input')!.value,
    ]);
  const initial = snapshot();
  const d = openDialog({
    title: key === undefined ? 'Eigen vak toevoegen' : 'Vak bewerken',
    size: 'form',
    dialogId: 'vak-modal',
    body,
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      {
        label: key === undefined ? 'Vak toevoegen' : 'Opslaan',
        variant: 'primary',
        id: 'save',
        onClick: save,
      },
    ],
  });
  d.setGuard(() => snapshot() !== initial);
}
