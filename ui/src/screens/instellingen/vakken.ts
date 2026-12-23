// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Vakken (step M3.3, board 110 A; admin): the vakken of the school with their codes,
// sectie and use. "Uit vakcodetabel…" and "Eigen vak…" add, the ⋮ menu edits and removes; every
// dialog saves at once, so the page has no save bar. A vak in use cannot be removed (M3 decision
// 70; the core refuses it too).

import type { MaatwerkApi } from '../../bridge/api';
import { reportSave } from '../../components/button';
import { cardMenuButton, showCardMenu, writeAction } from '../../components/card-menu';
import { confirmDialog } from '../../components/dialog';
import { currentSchoolYear } from '../../domain/ids';
import type { Vak } from '../../domain/types';
import {
  examYear,
  gebruikText,
  inGebruik,
  uitlegSlot,
  jaarlagenText,
  removeVak,
  type SchoolUsage,
  type VakCatalogue,
} from '../../domain/vak-catalogue';
import { sectieKeys, sectieNaam, sectieOf } from '../../domain/vakken';
import { openVakModal } from '../../modals/eigen-vak';
import { saveSchool } from '../../modals/toetsnummers';
import { examenjaarText, openVakcodetabel } from '../../modals/vakcodetabel';
import { toast } from '../../shell/toast';
import { Store, type School } from '../../store';
import { h } from '../../utils/dom';
import { ICONS } from '../../utils/icons';
import { cardButton } from './card';
import { GEBRUIK_ONBEKEND, readAll } from './gebruik';

export type VakkenApi = Pick<MaatwerkApi, 'vakCatalogue' | 'schoolUsage'>;

const chip = (text: string, kind = '') =>
  h('span', { class: `vak-chip${kind ? ` vak-chip--${kind}` : ''}` }, text);

/** The rows of the vak in the catalogue, by table. */
function rowsOf(vak: Vak, catalogue: VakCatalogue) {
  return {
    havoVwo: catalogue.havoVwo.find((v) => v.code === vak.codes?.havoVwo),
    vmbo: catalogue.vmbo.find((v) => v.code === vak.codes?.vmbo),
  };
}

function codeChips(key: string, vak: Vak, catalogue: VakCatalogue): HTMLElement[] {
  if (!vak.codes?.havoVwo && !vak.codes?.vmbo) return [chip(`Eigen ${key}`, 'eigen')];
  const year = examYear(currentSchoolYear());
  const { havoVwo, vmbo } = rowsOf(vak, catalogue);
  const last = [havoVwo, vmbo].flatMap((v) =>
    v && v.laatsteExamenjaar !== null ? [chip(examenjaarText(v, year), 'warn')] : [],
  );
  return [
    ...(vak.codes.havoVwo ? [chip(`Havo/vwo ${vak.codes.havoVwo}`)] : []),
    ...(vak.codes.vmbo ? [chip(`Vmbo ${vak.codes.vmbo}`)] : []),
    ...last.slice(0, 1),
  ];
}

/** The grey line: the legal names that differ, or "eigen vak · klas 1-3". */
function subText(vak: Vak, catalogue: VakCatalogue): string {
  const { havoVwo, vmbo } = rowsOf(vak, catalogue);
  const klas = jaarlagenText(vak.jaarlagen);
  if (!havoVwo && !vmbo) return `eigen vak · ${klas}`;
  const names = [...new Set([havoVwo?.naam, vmbo?.naam])].filter(
    (n) => n && n.toLowerCase() !== vak.naam.toLowerCase(),
  );
  return [...names, klas].join(' · ');
}

const afkortingen = (vak: Vak, catalogue: VakCatalogue): string => {
  const { havoVwo, vmbo } = rowsOf(vak, catalogue);
  const legal = [...new Set([havoVwo?.afkorting, vmbo?.afkorting])].filter(Boolean);
  return legal.join(', ') || (vak.csv ?? []).slice(0, 2).join(', ');
};

const matches = (q: string, key: string, vak: Vak) =>
  [key, vak.naam, vak.codes?.havoVwo, vak.codes?.vmbo, ...(vak.csv ?? [])].some((t) =>
    t?.toLowerCase().includes(q),
  );

export async function renderVakken(body: HTMLElement, api: VakkenApi): Promise<void> {
  const [catalogue, { value: usage, notice }, loaded] = await Promise.all([
    api.vakCatalogue(),
    readAll(api.schoolUsage(), 'vakken-onbekend', 'Het gebruik van de vakken is niet te tellen.'),
    Store.loadSchool(),
  ]);
  const school: School = loaded ?? {};
  const reload = () => renderVakken(body, api);
  const all = Object.entries(school.vakken ?? {})
    .flatMap(([key, v]) => (v ? [[key, v] as [string, Vak]] : []))
    .sort((a, b) => a[1].naam.localeCompare(b[1].naam, 'nl'));

  const zoek = h('input', {
    type: 'search',
    class: 'search-input vakken-zoek',
    id: 'vakken-zoek',
    placeholder: 'Zoek vak of code',
    'aria-label': 'Zoek vak of code',
    'data-no-dirty': '',
    // Kept over a reload: the row just edited stays in view.
    value: body.querySelector<HTMLInputElement>('#vakken-zoek')?.value ?? '',
  });
  const secties = sectieKeys(school).length;
  const telling = h(
    'span',
    { class: 'vakken-bar__count' },
    `${all.length === 1 ? '1 vak' : `${all.length} vakken`} · ${secties === 1 ? '1 sectie' : `${secties} secties`}`,
  );
  const eigen = cardButton('+ Eigen vak…', 'btn btn--secondary');
  eigen.id = 'btn-eigen-vak';
  const tabel = cardButton('+ Uit vakcodetabel…', 'btn btn--primary');
  tabel.id = 'btn-vakcodetabel';
  const edit = (key?: string) =>
    openVakModal({ ...(key ? { key } : {}), school, usage, catalogue, onSaved: reload });
  eigen.addEventListener('click', () => edit());
  tabel.addEventListener('click', () => openVakcodetabel({ school, catalogue, onSaved: reload }));

  const tbody = h('tbody');
  const rowOf = ([key, vak]: [string, Vak]) => {
    const sectie = sectieOf(key, school);
    const geenSectie = h(
      'button',
      { type: 'button', class: 'pill pill--amber vakken-geen-sectie' },
      'Nog geen sectie',
    );
    geenSectie.addEventListener('click', () => edit(key));
    const menu = h('td', { class: 'vakken-table__menu' });
    menu.innerHTML = cardMenuButton({ vak: key }, `Meer acties voor ${vak.naam}`);
    return h(
      'tr',
      { 'data-vak': key },
      h(
        'th',
        { scope: 'row' },
        h('span', { class: 'vakken-table__naam' }, vak.naam),
        h('span', { class: 'vakken-table__sub' }, subText(vak, catalogue)),
      ),
      h('td', { class: 'vc-table__muted' }, afkortingen(vak, catalogue)),
      h('td', {}, h('span', { class: 'vak-chips' }, ...codeChips(key, vak, catalogue))),
      h('td', {}, sectie ? sectieNaam(sectie, school) : geenSectie),
      h('td', { class: 'vc-table__muted' }, usage ? gebruikText(usage.vakken[key]) : 'onbekend'),
      menu,
    );
  };
  const draw = () => {
    const q = zoek.value.trim().toLowerCase();
    const shown = all.filter(([key, vak]) => !q || matches(q, key, vak));
    tbody.replaceChildren(
      ...(shown.length
        ? shown.map(rowOf)
        : [
            h(
              'tr',
              {},
              h(
                'td',
                { colspan: 6, class: 'vc-table__muted' },
                all.length ? 'Geen vak gevonden.' : 'De school heeft nog geen vakken.',
              ),
            ),
          ]),
    );
  };
  zoek.addEventListener('input', draw);
  tbody.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('.card-menu-btn');
    const key = btn?.dataset.vak;
    if (!btn || !key) return;
    void showCardMenu(
      btn,
      vakMenu(key, school, usage, () => edit(key), reload),
    );
  });
  draw();

  body.replaceChildren(
    h(
      'p',
      { class: 'settings-source' },
      `Vakcodetabel: ${catalogue.bron.regeling}, geldend vanaf ${catalogue.bron.geldigVanaf.split('-').reverse().join('-')} (meegeleverd met Maatwerk).`,
    ),
    ...notice,
    h(
      'div',
      { class: 'vakken-bar' },
      zoek,
      telling,
      h('span', { class: 'settings-savebar__spacer' }),
      eigen,
      tabel,
    ),
    h(
      'section',
      { class: 'card inst-card inst-card--table' },
      h(
        'table',
        { class: 'inst-table vakken-table', id: 'vakken-table' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ...['Vak', 'Afk.', 'Vakcode', 'Sectie', 'Gebruik'].map((t) =>
              h('th', { scope: 'col' }, t),
            ),
            h('th', { scope: 'col', 'aria-label': 'Acties' }),
          ),
        ),
        tbody,
      ),
    ),
  );
}

function vakMenu(
  key: string,
  school: School,
  usage: SchoolUsage | null,
  edit: () => void,
  reload: () => Promise<void>,
) {
  const naam = school.vakken?.[key]?.naam ?? key;
  const remove = async () => {
    const ok = await confirmDialog(
      `${naam} is nog niet gebruikt en verdwijnt uit de vakken van de school.`,
      { title: `${naam} verwijderen?`, okLabel: 'Verwijderen', danger: true },
    );
    if (!ok) return;
    try {
      if (!(await saveSchool((s) => removeVak(s, key)))) return;
    } catch (e) {
      reportSave(e);
      return;
    }
    toast(`${naam} verwijderd.`, 'success');
    await reload();
  };
  return [
    writeAction({ icon: ICONS.pen, label: 'Bewerken', run: edit }),
    writeAction({
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      disabled: !usage
        ? GEBRUIK_ONBEKEND
        : inGebruik(usage.vakken[key])
          ? `In gebruik: ${gebruikText(usage.vakken[key])}`
          : uitlegSlot(usage.vakken[key], school.vakken?.[key]),
      run: remove,
    }),
  ];
}
