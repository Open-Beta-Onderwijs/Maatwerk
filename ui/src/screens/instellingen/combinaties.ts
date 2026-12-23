// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Combinatievakken / -groepen (step M3.3, board 128 A): which schoolsoorten and
// vakken a sectie always takes together (M3 decision 43). For the voorzitter and secretaris (their
// sectie) and the admin, who picks the sectie first. The picker disables what cannot go together
// and says why (M3 decision 61). After the migration an amber notice has "Accepteren" (M3 decision
// 52). A change that gives exams another number is confirmed first (M3 decision 90); "Nummers
// herstellen" finishes one that was interrupted. Everything saves at once.

import type { MaatwerkApi } from '../../bridge/api';
import { reportSave, runSave } from '../../components/button';
import { chipGroup } from '../../components/chips';
import {
  categorie,
  categorieHeading,
  categorieKey,
  compareCategories,
} from '../../domain/categories';
import { currentSchoolYear } from '../../domain/ids';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import type { Group } from '../../domain/types';
import {
  addCombinatie,
  beideGevolgd,
  removeCombinatie,
  soortBlocked,
  vakBlocked,
  type CombiContext,
  type CombiSoort,
} from '../../domain/vak-catalogue';
import { sectieKeys, sectieNaam, vakkenOf, vakNaam } from '../../domain/vakken';
import { doubleNumbers, repairNumbers, saveSchool } from '../../modals/toetsnummers';
import { toast } from '../../shell/toast';
import { Store, type School } from '../../store';
import { h } from '../../utils/dom';
import { cardButton, settingsCard } from './card';
import { readAll } from './gebruik';

export type CombinatiesApi = Pick<MaatwerkApi, 'vakCatalogue'>;

/** The sectie the admin looked at last. */
let gekozenSectie = '';

interface Page extends CombiContext {
  school: School;
  /** The groups of the sectie in the current school year. */
  groups: readonly Group[];
  reload(): Promise<void>;
}

const joined = (names: readonly string[]) =>
  names.map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n)).join(' & ');

/** Saves one change; true when it was saved. */
async function save(p: Page, change: (s: School) => School, done: string): Promise<boolean> {
  try {
    if (!(await saveSchool(change))) return false;
  } catch (e) {
    reportSave(e);
    // The school may have changed under the page.
    await p.reload();
    return false;
  }
  toast(done, 'success');
  await p.reload();
  return true;
}

/** The categories of the groups of this school year, as the lists will show them. */
function categorieen(p: Page) {
  const all = new Map(
    p.groups.map((g) => {
      const c = categorie(p.school, p.sectie, {
        jaarlaag: String(g.jaarlaag ?? ''),
        schoolsoorten: (g.schoolsoort as string[] | undefined) ?? [],
        vakken: g.vak ? [g.vak] : [],
      });
      return [categorieKey(c), c] as const;
    }),
  );
  return [...all.values()].sort((a, b) => compareCategories(p.school, p.sectie, a, b));
}

/** What the combination does: "Vwo & gymnasium 1 t/m 6", "Vwo 4 wiskunde A & wiskunde C". */
function gevolg(p: Page, soort: CombiSoort, set: readonly string[]): string {
  const vakken = vakkenOf(p.sectie, p.school);
  if (soort === 'schoolsoorten') {
    const jl = vakken
      .filter(([, v]) => v.schoolsoorten.some((s) => set.includes(s)))
      .flatMap(([, v]) => v.jaarlagen)
      .sort();
    return jl.length ? `Kopje ${joined(set)} ${jl[0]} t/m ${jl.at(-1)}` : '';
  }
  const [first, ...rest] = vakken.filter(([k]) => set.includes(k)).map(([, v]) => v);
  const at = (list: (v: typeof first) => readonly string[] | undefined) =>
    (list(first) ?? []).find((x) => rest.every((v) => list(v)?.includes(x)));
  const jaarlaag = at((v) => v?.jaarlagen);
  const schoolsoort = at((v) => v?.schoolsoorten);
  if (!jaarlaag || !schoolsoort) return '';
  const c = categorie(p.school, p.sectie, { jaarlaag, schoolsoorten: [schoolsoort], vakken: set });
  return `Kopje ${categorieHeading(p.school, p.sectie, c)}`;
}

interface Kaart {
  soort: CombiSoort;
  titel: string;
  line: string;
  /** What can be combined, with its name. */
  items: readonly (readonly [string, string])[];
  /** Why the card has nothing to combine. */
  none: string;
  blocked(value: string, picked: readonly string[]): string | null;
}

function kaart(p: Page, k: Kaart): HTMLElement {
  const sectie = p.school.secties?.[p.sectie];
  const sets = sectie?.combinaties?.[k.soort] ?? [];
  const naam = (v: string) => k.items.find(([key]) => key === v)?.[1] ?? vakNaam(v, p.school);
  const plus = cardButton('+ Combinatie');
  const { card, body } = settingsCard({
    title: k.titel,
    line: k.line,
    actions: k.items.length > 1 ? [plus] : [],
    className: 'combi-card',
  });
  card.dataset.soort = k.soort;

  for (const set of sets) {
    const names = set.map(naam);
    const remove = h(
      'button',
      {
        type: 'button',
        class: 'btn btn--icon combi-row__remove',
        'aria-label': `Combinatie ${joined(names)} opheffen`,
        title: 'Combinatie opheffen',
      },
      '✕',
    );
    remove.addEventListener('click', () => {
      if (remove.disabled) return;
      remove.disabled = true;
      void save(
        p,
        (s) => removeCombinatie(s, p.sectie, k.soort, set),
        `${joined(names)} zijn niet meer gecombineerd.`,
      ).finally(() => (remove.disabled = false));
    });
    body.append(
      h(
        'div',
        { class: 'combi-row' },
        h(
          'span',
          { class: 'combi-row__delen' },
          ...names.flatMap((n, i) => [
            i > 0 && h('span', { class: 'combi-row__amp' }, '&'),
            h('span', { class: 'vak-chip vak-chip--eigen' }, n),
          ]),
        ),
        sectie?.combinatiesBevestigd !== true &&
          h(
            'span',
            { class: 'vak-chip vak-chip--warn', title: 'Afgeleid bij het bijwerken naar 1.3' },
            'afgeleid',
          ),
        h('span', { class: 'combi-row__gevolg' }, gevolg(p, k.soort, set)),
        remove,
      ),
    );
  }
  if (!sets.length)
    body.append(
      h('p', { class: 'combi-empty' }, k.items.length > 1 ? 'Nog niets gecombineerd.' : k.none),
    );
  plus.addEventListener('click', () => {
    plus.disabled = true;
    const picker = kiezer(p, k, () => {
      picker.remove();
      plus.disabled = false;
      plus.focus();
    });
    body.append(picker);
    picker.querySelector<HTMLElement>('.chip-btn:not(:disabled)')?.focus();
  });
  return card;
}

/** "Nieuwe combinatie": chips, with why the others cannot join. */
function kiezer(p: Page, k: Kaart, close: () => void): HTMLElement {
  const hint = h('p', { class: 'inst-row__hint', 'aria-live': 'polite' });
  const ok = cardButton('Combineren', 'btn btn--primary btn--sm');
  const cancel = cardButton('Annuleren');
  const chips = (picked: readonly string[]) =>
    k.items.map(([value, label]) => ({ value, label, blocked: k.blocked(value, picked) }));
  const update = () => {
    const picked = group.read();
    const next = chips(picked);
    group.set(next);
    ok.disabled = picked.length < 2;
    hint.textContent = next
      .flatMap((c) =>
        c.blocked ? [`${c.label}: ${c.blocked.charAt(0).toLowerCase()}${c.blocked.slice(1)}.`] : [],
      )
      .join(' ');
  };
  const group = chipGroup({
    id: `combi-${k.soort}`,
    label: `${k.titel} kiezen`,
    chips: chips([]),
    on: [],
    onChange: update,
  });
  update();
  cancel.addEventListener('click', close);
  ok.addEventListener('click', () => {
    const picked = group.read();
    const names = joined(picked.map((v) => k.items.find(([key]) => key === v)?.[1] ?? v));
    void runSave(ok, () =>
      save(p, (s) => addCombinatie(s, p.sectie, k.soort, picked), `${names} zijn gecombineerd.`),
    );
  });
  return h(
    'div',
    { class: 'combi-kiezer' },
    h('p', { class: 'combi-kiezer__title' }, 'Nieuwe combinatie: kies er twee of meer'),
    group.element,
    hint,
    h('div', { class: 'combi-kiezer__foot' }, cancel, ok),
  );
}

/** "Zo wordt het in Groepen en Toetsen": the filters and headings of this school year's groups. */
function voorbeeld(p: Page): HTMLElement {
  const { card, body } = settingsCard({
    title: 'Zo wordt het in Groepen en Toetsen',
    line: `Met de groepen van ${currentSchoolYear()}.`,
  });
  const all = categorieen(p);
  if (!all.length) {
    body.append(h('p', { class: 'combi-empty' }, 'Er zijn nog geen groepen in dit schooljaar.'));
    return card;
  }
  const soorten = [
    ...new Set(
      all
        .filter((c) => c.schoolsoorten.length)
        .map((c) =>
          c.samen
            ? joined(c.schoolsoorten)
            : c.schoolsoorten.map((s, i) => (i ? s.toLowerCase() : s)).join(' / '),
        ),
    ),
  ];
  const sets = p.school.secties?.[p.sectie]?.combinaties?.vakken ?? [];
  const vakken = [
    ...new Set(
      vakkenOf(p.sectie, p.school).map(([key, v]) => {
        const set = sets.find((x) => x.includes(key));
        return set ? joined(set.map((x) => vakNaam(x, p.school))) : v.naam;
      }),
    ),
  ];
  // The headings of the lowest klas and of the lowest one of the bovenbouw.
  const klassen = [...new Set(all.map((c) => c.jaarlaag))].filter(Boolean);
  const shown = [klassen[0], klassen.find((j) => Number(j) >= 4)].filter((j) => !!j);
  const lijst = (kop: string, items: readonly string[], cls = '') =>
    h(
      'div',
      { class: `combi-voorbeeld__col${cls}` },
      h('h5', {}, kop),
      h('ul', {}, ...items.map((i) => h('li', {}, i))),
    );
  body.append(
    h(
      'div',
      { class: 'combi-voorbeeld' },
      lijst('Filter Schoolsoort', ['Alle', ...soorten]),
      vakken.length > 1 && lijst('Filter Vak', ['Alle', ...vakken]),
      lijst(
        `Kopjes (klas ${[...new Set(shown)].join(' en ')})`,
        all
          .filter((c) => shown.includes(c.jaarlaag))
          .map((c) => categorieHeading(p.school, p.sectie, c)),
        ' combi-voorbeeld__col--kopjes',
      ),
    ),
  );
  return card;
}

function meldingen(p: Page, dubbel: number): HTMLElement[] {
  const out: HTMLElement[] = [];
  const sectie = p.school.secties?.[p.sectie];
  if (dubbel) {
    const herstel = cardButton('Nummers herstellen');
    herstel.addEventListener('click', () => {
      void runSave(herstel, async () => {
        if (!(await repairNumbers())) return;
        toast('De toetsnummers zijn hersteld.', 'success');
        await p.reload();
      });
    });
    out.push(
      h(
        'div',
        { class: 'inst-notice', role: 'status', id: 'combi-dubbel' },
        h(
          'span',
          {},
          'Er staan toetsnummers dubbel, bijvoorbeeld door een wijziging die niet helemaal klaar is.',
        ),
        herstel,
      ),
    );
  }
  const c = sectie?.combinaties;
  if (
    sectie &&
    sectie.combinatiesBevestigd !== true &&
    (c?.schoolsoorten.length || c?.vakken.length)
  ) {
    const accept = cardButton('Accepteren');
    accept.addEventListener('click', () => {
      void runSave(accept, () =>
        save(
          p,
          (s) => {
            const now = s.secties?.[p.sectie];
            if (!now) throw new Error('Deze sectie is intussen door iemand anders verwijderd.');
            const next = { ...now, combinatiesBevestigd: true };
            return { ...s, secties: { ...s.secties, [p.sectie]: next } };
          },
          'Combinaties geaccepteerd.',
        ),
      );
    });
    out.push(
      h(
        'div',
        { class: 'inst-notice', role: 'status', id: 'combi-afgeleid' },
        h(
          'span',
          {},
          'Bij het bijwerken naar 1.3 heeft Maatwerk deze combinaties afgeleid uit gemengde groepen en gedeelde toetsen. Kloppen ze? Tot je ze accepteert, zien de voorzitter en secretaris deze melding.',
        ),
        accept,
      ),
    );
  }
  return out;
}

/** Renders the page; `own` is the sectie of the bestuur, null for the admin (who picks one). */
export async function renderCombinaties(
  body: HTMLElement,
  api: CombinatiesApi,
  own: string | null,
): Promise<void> {
  const year = currentSchoolYear();
  const [catalogue, loaded, allGroups, { value: dubbel, notice }] = await Promise.all([
    api.vakCatalogue(),
    Store.loadSchool(),
    Store.getGroups(year, own),
    readAll(doubleNumbers(), 'nummers-onbekend', 'Dubbele toetsnummers zijn niet te vinden.'),
  ]);
  const school = loaded ?? {};
  const keys = sectieKeys(school);
  if (!own && !keys.includes(gekozenSectie)) gekozenSectie = keys[0] ?? '';
  const sectie = own ?? gekozenSectie;
  const groups = allGroups.filter((g) => g.subject?.toLowerCase() === sectie.toLowerCase());
  const p: Page = {
    school,
    sectie,
    groups,
    nietCombineerbaar: catalogue.nietCombineerbaar,
    beide: beideGevolgd(groups, sectie),
    reload: () => renderCombinaties(body, api, own),
  };
  const kies = h(
    'select',
    { id: 'combi-sectie', 'data-no-dirty': '' },
    ...keys.map((k) => h('option', { value: k }, sectieNaam(k, school))),
  );
  kies.value = sectie;
  kies.addEventListener('change', () => {
    gekozenSectie = kies.value;
    p.reload().then(() => body.querySelector<HTMLElement>('#combi-sectie')?.focus(), reportSave);
  });
  const soorten = school.schoolsoort?.length ? school.schoolsoort : SCHOOLSOORTEN;
  const kaarten: Kaart[] = [
    {
      soort: 'schoolsoorten',
      titel: 'Schoolsoorten combineren',
      line: 'De schoolsoorten van de school. Een gemengde klas (havo/vwo) staat hier los van.',
      items: SCHOOLSOORTEN.filter((s) => soorten.includes(s)).map((s) => [s, s]),
      none: 'De school heeft één schoolsoort: er is niets te combineren.',
      blocked: (v) => soortBlocked(p, v),
    },
    {
      soort: 'vakken',
      titel: 'Vakken combineren',
      line: 'Alleen vakken die in dezelfde jaarlagen gegeven worden.',
      items: vakkenOf(sectie, school).map(([k, v]) => [k, v.naam]),
      none: 'Deze sectie heeft één vak: er is niets te combineren.',
      blocked: (v, picked) => vakBlocked(p, v, picked),
    },
  ];
  body.replaceChildren(
    ...(own
      ? []
      : [
          h(
            'div',
            { class: 'vakken-bar' },
            h('label', { for: 'combi-sectie', class: 'combi-sectie__label' }, 'Sectie'),
            kies,
          ),
        ]),
    ...notice,
    ...meldingen(p, dubbel?.toetsen.length ?? 0),
    h('div', { class: 'combi-cards' }, ...kaarten.map((k) => kaart(p, k))),
    voorbeeld(p),
  );
}
