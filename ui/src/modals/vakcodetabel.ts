// SPDX-License-Identifier: AGPL-3.0-or-later

// "Uit vakcodetabel…" (Instellingen › Vakken, board 111 A): picks vakken of Bijlage VI, on the tabs
// Havo en vwo and Vmbo. A vmbo code is linked to a vak the school has (or has just picked), or
// becomes a vak of its own (M3 decision 34). Vakken past their last exam year are behind "Meer
// tonen", as are the others few schools have (M3 decisions 33, 36). Saves at once.

import { openDialog, type Dialog } from '../components/dialog';
import { reportSave } from '../components/button';
import { currentSchoolYear } from '../domain/ids';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import {
  capital,
  catalogueRows,
  examYear,
  linkVmbo,
  offeredSoorten,
  vakFromRow,
  vakWithCode,
  type CatalogusVak,
  type Tabel,
  type VakCatalogue,
} from '../domain/vak-catalogue';
import { vakNaam } from '../domain/vakken';
import { toast } from '../shell/toast';
import type { School } from '../store';
import { h } from '../utils/dom';
import { saveSchool } from './toetsnummers';

/** The rows chosen on the two tabs; a vmbo row with the vak key it is linked to ('': a new vak). */
export interface Keuze {
  havoVwo: string[];
  vmbo: Map<string, string>;
}

/** The school with the chosen rows; what the school got meanwhile is left as it is. */
export function addVakken(school: School, catalogue: VakCatalogue, keuze: Keuze): School {
  const soorten = school.schoolsoort?.length ? school.schoolsoort : [...SCHOOLSOORTEN];
  const vakken = { ...school.vakken };
  const has = (tabel: Tabel, code: string) =>
    vakWithCode({ vakken }, tabel, code) !== undefined || vakken[code] !== undefined;
  for (const code of keuze.havoVwo) {
    const row = catalogue.havoVwo.find((v) => v.code === code);
    if (row && !has('havoVwo', code)) vakken[code] = vakFromRow(row, 'havoVwo', soorten);
  }
  for (const [code, target] of keuze.vmbo) {
    const row = catalogue.vmbo.find((v) => v.code === code);
    if (!row || vakWithCode({ vakken }, 'vmbo', code) !== undefined) continue;
    const vak = target ? vakken[target] : undefined;
    if (vak && !vak.codes?.vmbo) vakken[target] = linkVmbo(vak, row, soorten);
    else if (!has('vmbo', code)) vakken[code] = vakFromRow(row, 'vmbo', soorten);
  }
  return { ...school, vakken };
}

/** The vakken a vmbo code can be linked to: with a legal code and no vmbo code yet. */
export function linkTargets(
  school: School,
  catalogue: VakCatalogue,
  keuze: Keuze,
  code: string,
): [key: string, naam: string][] {
  const taken = new Set([...keuze.vmbo].flatMap(([c, t]) => (c === code || !t ? [] : [t])));
  const have = Object.entries(school.vakken ?? {}).flatMap(([key, v]) =>
    v?.codes?.havoVwo && !v.codes.vmbo ? [[key, v.naam] as [string, string]] : [],
  );
  const picked = keuze.havoVwo.flatMap((c) => {
    const row = catalogue.havoVwo.find((v) => v.code === c);
    return row && !school.vakken?.[c] ? [[c, capital(row.naam)] as [string, string]] : [];
  });
  return [...have, ...picked]
    .filter(([key]) => !taken.has(key))
    .sort((a, b) => a[1].localeCompare(b[1], 'nl'));
}

/** The remark on the exam years, e.g. "t/m examenjaar 2028". */
export function examenjaarText(v: CatalogusVak, year: number): string {
  if (v.laatsteExamenjaar !== null) return `t/m examenjaar ${v.laatsteExamenjaar}`;
  return v.vanaf !== null && v.vanaf > year ? `vanaf examenjaar ${v.vanaf}` : '';
}

const TABS: [Tabel, string][] = [
  ['havoVwo', 'Havo en vwo'],
  ['vmbo', 'Vmbo'],
];

export function openVakcodetabel(o: {
  school: School;
  catalogue: VakCatalogue;
  onSaved: () => unknown;
}): void {
  const { school, catalogue } = o;
  const soorten = school.schoolsoort?.length ? school.schoolsoort : [...SCHOOLSOORTEN];
  const year = examYear(currentSchoolYear());
  const keuze: Keuze = { havoVwo: [], vmbo: new Map() };
  const onlyVmbo = soorten.every((s) => s.startsWith('Vmbo'));
  let tabel: Tabel = onlyVmbo ? 'vmbo' : 'havoVwo';

  const tabs = h(
    'div',
    { class: 'segmented', role: 'group', 'aria-label': 'Tabel' },
    ...TABS.map(([id, label]) =>
      h('button', { type: 'button', class: 'segmented__opt', 'data-tabel': id }, label),
    ),
  );
  const zoek = h('input', {
    type: 'search',
    class: 'search-input',
    id: 'vc-zoek',
    placeholder: 'Zoek vak of code',
    'aria-label': 'Zoek vak of code',
  });
  const meer = h('input', { type: 'checkbox', id: 'vc-meer' });
  const table = h('table', { class: 'inst-table vc-table' });
  const scroll = h('div', { class: 'vc-scroll' }, table);
  const status = h('p', { class: 'vc-status', role: 'status' });

  const count = () => keuze.havoVwo.length + keuze.vmbo.size;
  const isPicked = (code: string) =>
    tabel === 'vmbo' ? keuze.vmbo.has(code) : keuze.havoVwo.includes(code);
  const pick = (v: CatalogusVak, on: boolean) => {
    if (tabel === 'vmbo') {
      if (!on) keuze.vmbo.delete(v.code);
      else {
        // The vak of the same name, if there is one: usually it is that one.
        const same = linkTargets(school, catalogue, keuze, v.code).find(
          ([, naam]) => naam.toLowerCase() === v.naam.toLowerCase(),
        );
        keuze.vmbo.set(v.code, same?.[0] ?? '');
      }
    } else if (on) keuze.havoVwo.push(v.code);
    else {
      keuze.havoVwo = keuze.havoVwo.filter((c) => c !== v.code);
      for (const [c, target] of keuze.vmbo) if (target === v.code) keuze.vmbo.set(c, '');
    }
  };

  const linkCell = (v: CatalogusVak, had: string | undefined): HTMLElement | string => {
    if (had) return vakNaam(had, school);
    if (!keuze.vmbo.has(v.code)) return '';
    const select = h(
      'select',
      { 'aria-label': `Vak in Maatwerk voor ${v.naam}` },
      h('option', { value: '' }, 'Nieuw vak'),
      ...linkTargets(school, catalogue, keuze, v.code).map(([key, naam]) =>
        h('option', { value: key }, naam),
      ),
    );
    select.value = keuze.vmbo.get(v.code)!;
    select.addEventListener('change', () => {
      keuze.vmbo.set(v.code, select.value);
      draw();
    });
    return select;
  };

  const rowOf = (v: CatalogusVak): HTMLElement => {
    const had = vakWithCode(school, tabel, v.code);
    const on = had !== undefined || isPicked(v.code);
    const blocked = had
      ? 'Dit vak heeft de school al. Verwijderen kan in de lijst met vakken.'
      : offeredSoorten(v, soorten).length
        ? null
        : 'De school heeft geen schoolsoort met dit vak';
    const box = h('input', {
      type: 'checkbox',
      'data-code': v.code,
      'aria-label': `${capital(v.naam)} kiezen`,
      disabled: !!blocked,
    });
    box.checked = on;
    box.addEventListener('change', () => {
      pick(v, box.checked);
      draw();
    });
    const code = (soort: string) => (v.schoolsoorten.includes(soort) ? v.code : '—');
    const kolommen =
      tabel === 'vmbo'
        ? ['Vmbo-bb', 'Vmbo-kb', 'Vmbo-gl', 'Vmbo-tl'].map(code)
        : ['Havo', 'Vwo'].map(code);
    const jaren = examenjaarText(v, year);
    return h(
      'tr',
      { class: `${on ? 'is-picked' : ''}${blocked ? ' is-locked' : ''}`, title: blocked },
      h('td', {}, box),
      h('td', {}, capital(v.naam), jaren && h('span', { class: `vak-chip vak-chip--warn` }, jaren)),
      h('td', { class: 'vc-table__muted' }, v.afkorting),
      ...kolommen.map((c) => h('td', { class: 'vc-table__code' }, c)),
      tabel === 'vmbo' && h('td', { class: 'vc-table__link' }, linkCell(v, had)),
    );
  };

  const draw = () => {
    for (const b of tabs.querySelectorAll<HTMLElement>('button'))
      b.setAttribute('aria-pressed', String(b.dataset.tabel === tabel));
    const rows = catalogueRows(catalogue[tabel], {
      zoek: zoek.value,
      meer: meer.checked,
      year,
      has: (code) => isPicked(code) || vakWithCode(school, tabel, code) !== undefined,
    });
    const focused = (document.activeElement as HTMLElement | null)?.dataset.code;
    const heads = [
      'Kiezen',
      'Wettelijke vaknaam',
      'Afk.',
      ...(tabel === 'vmbo' ? ['Bb', 'Kb', 'Gl', 'Tl', 'Vak in Maatwerk'] : ['Havo', 'Vwo']),
    ];
    table.replaceChildren(
      h('thead', {}, h('tr', {}, ...heads.map((t) => h('th', { scope: 'col' }, t)))),
      h(
        'tbody',
        {},
        ...(rows.length
          ? rows.map(rowOf)
          : [
              h(
                'tr',
                {},
                h(
                  'td',
                  { colspan: heads.length, class: 'vc-table__muted' },
                  meer.checked
                    ? 'Geen vak gevonden.'
                    : 'Geen vak gevonden. Zet "Meer tonen" aan om ook de minder gebruikte vakken te zien.',
                ),
              ),
            ]),
      ),
    );
    if (focused) table.querySelector<HTMLElement>(`[data-code="${focused}"]`)?.focus();
    const n = count();
    status.textContent = n
      ? `${n === 1 ? '1 vak' : `${n} vakken`} gekozen.${tabel === 'vmbo' ? ' Een vmbo-vak koppel je aan een bestaand vak of je maakt er een nieuw vak van.' : ''}`
      : 'Vakken die de school al heeft, zijn aangevinkt en liggen vast.';
    const add = d?.footer.querySelector<HTMLButtonElement>('[data-action="add"]');
    if (add) {
      add.disabled = !n;
      add.textContent = n ? `Toevoegen (${n})` : 'Toevoegen';
    }
  };
  tabs.addEventListener('click', (e) => {
    const next = (e.target as HTMLElement).dataset.tabel;
    if (!next || next === tabel) return;
    tabel = next as Tabel;
    scroll.scrollTop = 0;
    draw();
  });
  zoek.addEventListener('input', () => draw());
  meer.addEventListener('change', () => draw());

  const add = async (dlg: Dialog) => {
    const n = count();
    try {
      if (!(await saveSchool((s) => addVakken(s, catalogue, keuze)))) return;
    } catch (e) {
      reportSave(e);
      return;
    }
    dlg.close();
    toast(`${n === 1 ? '1 vak' : `${n} vakken`} toegevoegd. Deel ze in bij een sectie.`, 'success');
    await o.onSaved();
  };
  let d: Dialog | null = null;
  d = openDialog({
    title: 'Vakken uit de vakcodetabel',
    size: 'lg',
    fixedHeight: true,
    dialogId: 'vakcodetabel',
    bodyClass: 'vc-body',
    body: h(
      'div',
      { class: 'vc' },
      h(
        'div',
        { class: 'vc-bar' },
        tabs,
        zoek,
        h(
          'label',
          { class: 'vc-meer', for: 'vc-meer' },
          meer,
          'Meer tonen (vervallen, beproeving, OCW-licentie, beroepsgericht)',
        ),
      ),
      scroll,
      status,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: 'Toevoegen', variant: 'primary', id: 'add', onClick: add },
    ],
  });
  d.setGuard(() => count() > 0);
  draw();
}
