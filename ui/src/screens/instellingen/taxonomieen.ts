// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Taxonomieën (M6.5 a, board 166; until then "RTTI-uitleg", step 45): per vak which
// taxonomie "staat voorop" (M6 decisions 54 and 86), and per taxonomie and jaarlaag the texts for
// students (`templates/<taxonomie>/`). The admin picks a vak of any sectie; a sectievoorzitter or
// -secretaris one of their own. The core refuses everyone else's write (`rights::check_rtti_write`).
// Nothing is saved before the save bar.

import { userMessage } from '../../bridge/errors';
import { confirmDialog, saveChangesDialog } from '../../components/dialog';
import type { SettingsContext, SettingsPage } from '../../components/settings-menu';
import { CustomSelect } from '../../custom-select';
import type { TaxonomieMetNiveaus } from '../../domain/grades';
import {
  heleTeksten,
  tekstenPad,
  zonderBestand,
  type AdviesData,
} from '../../domain/niveau-teksten';
import {
  metNiveaus,
  opgeslagen,
  TAXONOMIE_KEUZES,
  TAXONOMIEEN,
  type TaxonomieKeuze,
} from '../../domain/taxonomie';
import { withTaxonomie } from '../../domain/vak-catalogue';
import { allVakken, sectieNaam, sectieOf, vakkenOf, vakSchool } from '../../domain/vakken';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { el, h } from '../../utils/dom';
import { tekstKaarten } from './niveau-teksten';
import { segment } from './per-lijst';

/** The texts of one taxonomie and jaarlaag as loaded, and as they are now. */
interface Blad {
  taxonomie: TaxonomieMetNiveaus;
  jaar: string;
  pad: string;
  data: AdviesData;
  /** `data` as JSON when it was read or saved: what differs was changed here. */
  begin: string;
  hash: string;
  onleesbaar: boolean;
}

const bladNaam = (b: Blad) => `${TAXONOMIEEN[b.taxonomie].naam} klas ${b.jaar}`;
const jaarlagenVan = (vak: string): string[] =>
  (vakSchool().vakken?.[vak]?.jaarlagen ?? []).map(String);

/**
 * Each blad remembers the version it was read from, so saving cannot overwrite a change another
 * teacher made meanwhile (ADR-0003 C6). An unreadable file shows what the rapport would use; saving
 * asks before replacing it (review 4a m4).
 */
async function laadBlad(taxonomie: TaxonomieMetNiveaus, vak: string, jaar: string): Promise<Blad> {
  const pad = tekstenPad(taxonomie, vak, jaar);
  let data: AdviesData;
  let hash: string;
  let onleesbaar = false;
  try {
    const read = (await Store.loadVersioned(pad)) as { data: AdviesData | null; hash: string };
    data = heleTeksten(taxonomie, read.data);
    hash = read.hash;
  } catch (e) {
    data = zonderBestand(taxonomie);
    // The hash of the unreadable bytes: an explicit overwrite replaces exactly that file.
    hash = (e as { unreadableHash?: string | null } | null)?.unreadableHash ?? 'onleesbaar';
    onleesbaar = true;
  }
  return { taxonomie, jaar, pad, data, begin: JSON.stringify(data), hash, onleesbaar };
}

/** The admin's label of a vak: with its sectie in front when that has several (M3 decision 69). */
function labelMetSectie(key: string, naam: string): string {
  const sectie = sectieOf(key);
  return sectie && vakkenOf(sectie).length > 1 ? `${sectieNaam(sectie)} · ${naam}` : naam;
}

/** "Staat voorop" as `school.json` has it: RTTI without a choice. */
const vooropVan = (vak: string, school = vakSchool()): string =>
  school.secties?.[sectieOf(vak, school) ?? '']?.taxonomie?.[vak] ?? 'rtti';

/** Renders the page into `body`. `sectie`: of a sectievoorzitter or -secretaris; without it any vak. */
export async function renderTaxonomieen(
  body: HTMLElement,
  ctx: SettingsContext,
  { sectie }: { sectie?: string } = {},
): Promise<SettingsPage> {
  const active = Store.getActiveSubject() as string | null;
  const keuzes = (
    sectie ? vakkenOf(sectie).map(([key, v]) => [key, v.naam] as const) : allVakken()
  ).filter(([key]) => jaarlagenVan(key).length);
  const eerste = keuzes.find(([key]) => sectieOf(key) === active) ?? keuzes[0];
  if (!eerste) {
    body.replaceChildren(el('p', 'hint', 'Er zijn nog geen vakken.'));
    return { save: async () => true };
  }

  let vak = '';
  let jaar = '';
  let taxonomie: TaxonomieMetNiveaus = 'rtti';
  /** What is on disk, and what is chosen now. */
  let voorop = { begin: '', nu: '' };
  let bladen = new Map<TaxonomieMetNiveaus, Blad[]>();
  /** The newest choice; the texts of an older one that arrive later draw nothing. */
  let beurt = 0;

  // Choosing what to see is not an edit; "Staat voorop" is one, and says so itself.
  const kop = h('section', { class: 'card inst-card tax-kop', 'data-no-dirty': '' });
  const keuzeRij = h('div', { class: 'tax-keuze', 'data-no-dirty': '' });
  const inhoud = h('div', { class: 'tax-inhoud' });
  body.replaceChildren(kop, keuzeRij, inhoud);

  let vakSelect: CustomSelect | null = null;
  const vakHost = h('div', { id: 'taxonomie-vak' });
  if (!sectie && keuzes.length > 1) {
    vakSelect = new CustomSelect(vakHost, { onChange: (next) => void andereVak(next) });
    vakSelect.setOptions(
      keuzes.map(([value, naam]) => ({ value, label: labelMetSectie(value, naam) })),
    );
  }

  /** Draws `waar` again; a button in it keeps the focus. */
  function herteken(waar: HTMLElement, ...nieuw: HTMLElement[]): void {
    const f = waar.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.f
      : undefined;
    waar.replaceChildren(...nieuw);
    if (f)
      [...waar.querySelectorAll<HTMLElement>('[data-f]')].find((x) => x.dataset.f === f)?.focus();
  }

  function tekenKop(): void {
    const rij = (label: string, ...wat: HTMLElement[]) =>
      h('div', { class: 'tax-kop__rij' }, h('b', {}, label), ...wat);
    const inSectie = sectieOf(vak) !== undefined;
    herteken(
      kop,
      ...(vakSelect
        ? [rij('Vak', vakHost)]
        : sectie && keuzes.length > 1
          ? [
              rij(
                'Vak',
                segment('Vak', keuzes, vak, (next) => void andereVak(next)),
              ),
            ]
          : []),
      rij(
        'Staat voorop',
        ...(inSectie
          ? [
              segment(
                'Staat voorop',
                TAXONOMIE_KEUZES.map((t) => [t, TAXONOMIEEN[t].naam] as const),
                voorop.nu,
                (t) => {
                  voorop.nu = t;
                  ctx.markDirty();
                  tekenKop();
                },
              ),
              el(
                'span',
                'tax-kop__uitleg',
                'Al gekozen bij een nieuwe toets, en als eerste te zien in een overzicht met meer taxonomieën.',
              ),
            ]
          : [el('span', 'tax-kop__uitleg', 'Dit vak hoort nog bij geen sectie.')]),
      ),
    );
  }

  function tekenKeuze(): void {
    herteken(
      keuzeRij,
      el('b', '', 'Teksten voor'),
      segment(
        'Teksten voor',
        TAXONOMIE_KEUZES.filter(metNiveaus).map((t) => [t, TAXONOMIEEN[t].naam] as const),
        taxonomie,
        (t) => void toon({ taxonomie: t as TaxonomieMetNiveaus }),
      ),
      el('b', 'tax-keuze__jaar', 'Jaarlaag'),
      segment(
        'Jaarlaag',
        jaarlagenVan(vak).map((j) => [j, j] as const),
        jaar,
        (j) => void toon({ jaar: j }),
      ),
    );
  }

  /** Shows the texts of this choice, read the first time; edits of the other ones stay. */
  async function toon(nu: { taxonomie?: TaxonomieMetNiveaus; jaar?: string }): Promise<void> {
    const mijn = ++beurt;
    ({ taxonomie, jaar } = { taxonomie, jaar, ...nu });
    tekenKeuze();
    const hier = bladen;
    let rij = hier.get(taxonomie);
    if (!rij) {
      const t = taxonomie;
      inhoud.toggleAttribute('inert', true);
      rij = await Promise.all(jaarlagenVan(vak).map((j) => laadBlad(t, vak, j)));
      // Twice the same choice: the first one that was read counts.
      rij = hier.get(t) ?? rij;
      hier.set(t, rij);
      if (mijn !== beurt) return;
    }
    inhoud.toggleAttribute('inert', false);
    const blad = rij.find((b) => b.jaar === jaar)!;
    inhoud.replaceChildren(
      ...tekstKaarten({
        taxonomie,
        data: blad.data,
        andere: rij.filter((b) => b !== blad),
        gewijzigd: () => ctx.markDirty(),
      }),
    );
  }

  async function kiesVak(next: string): Promise<void> {
    vak = next;
    vakSelect?.setValue(vak);
    bladen = new Map();
    const nu = vooropVan(vak);
    voorop = { begin: nu, nu };
    tekenKop();
    const eerst = nu as TaxonomieKeuze;
    await toon({
      taxonomie: TAXONOMIE_KEUZES.includes(eerst) && metNiveaus(eerst) ? eerst : 'rtti',
      jaar: jaarlagenVan(vak)[0]!,
    });
  }

  async function andereVak(next: string): Promise<void> {
    if (next === vak) return;
    if (ctx.isDirty()) {
      // As leaving the page (decision 171): save, drop or stay.
      const choice = await saveChangesDialog('Taxonomieën');
      if (choice === 'cancel' || (choice === 'save' && !(await save()))) {
        vakSelect?.setValue(vak);
        return;
      }
    }
    ctx.markClean();
    await kiesVak(next);
  }

  /** False when it was refused; the reason is on screen then. */
  async function bewaarVoorop(): Promise<boolean> {
    const { begin, nu } = voorop;
    if (nu === begin) return true;
    const hier = vak;
    try {
      await Store.updateSchool((s) => {
        const key = sectieOf(hier, s);
        const opSchijf = vooropVan(hier, s);
        if (!key) throw new Error('Dit vak hoort nog bij geen sectie.');
        if (opSchijf !== begin && opSchijf !== nu)
          throw new Error(
            'Iemand anders heeft intussen een andere taxonomie voorop gezet. Kies Annuleren om de nieuwste keuze te zien.',
          );
        s.secties![key] = withTaxonomie(s.secties![key]!, hier, opgeslagen(nu as TaxonomieKeuze));
      });
    } catch (e) {
      toast(`Staat voorop is niet opgeslagen. ${userMessage(e)}`, 'error');
      return false;
    }
    voorop = { begin: nu, nu };
    return true;
  }

  /** Saves the texts that were changed here; false when one did not save. */
  async function bewaarTeksten(): Promise<boolean> {
    let nieuw = [...bladen.values()].flat().filter((b) => JSON.stringify(b.data) !== b.begin);
    const stuk = nieuw.filter((b) => b.onleesbaar);
    let overgeslagen: Blad[] = [];
    if (stuk.length) {
      const overwrite = await confirmDialog(
        `Het bestand van ${stuk.map(bladNaam).join(', ')} is onleesbaar (beschadigd of half gesynchroniseerd). ` +
          'Overschrijven met wat je hier ziet? Anders wordt alleen de rest opgeslagen.',
        { title: 'Onleesbaar bestand', okLabel: 'Overschrijven', danger: true },
      );
      if (!overwrite) {
        overgeslagen = stuk;
        nieuw = nieuw.filter((b) => !b.onleesbaar);
      }
    }
    const mislukt: { blad: Blad; reden: unknown }[] = [];
    await Promise.all(
      nieuw.map(async (blad) => {
        const json = JSON.stringify(blad.data);
        try {
          blad.hash = (await Store.saveVersioned(blad.pad, blad.data, blad.hash)) as string;
          blad.begin = json;
          blad.onleesbaar = false;
        } catch (reden) {
          mislukt.push({ blad, reden });
        }
      }),
    );
    if (!mislukt.length) {
      if (!overgeslagen.length) return true;
      // The typed text is only on the screen, so the save bar stays (review M6.5 m1).
      toast(
        `Niet opgeslagen: ${overgeslagen.map(bladNaam).join(', ')}. De rest is wel opgeslagen. ` +
          'Kies Annuleren om het bestand te laten zoals het is.',
        'error',
      );
      return false;
    }
    if (mislukt.some(({ reden }) => (reden as { code?: string } | null)?.code === 'conflict')) {
      toast(
        `Niet opgeslagen: ${mislukt.map((m) => bladNaam(m.blad)).join(', ')}. Iemand anders heeft ` +
          'dit intussen gewijzigd (of het bestand is onleesbaar). De rest is wel opgeslagen. ' +
          'Kies Annuleren om de nieuwste versie te zien.',
        'error',
      );
    } else toast(`Niet opgeslagen. ${userMessage(mislukt[0]!.reden)}`, 'error');
    return false;
  }

  /** The vak and the choices cannot change while it saves (review 45 m2). */
  async function save(): Promise<boolean> {
    for (const x of [kop, keuzeRij]) x.inert = true;
    try {
      const teksten = await bewaarTeksten();
      const ok = (await bewaarVoorop()) && teksten;
      if (ok) toast('Instellingen opgeslagen.', 'success');
      return ok;
    } finally {
      for (const x of [kop, keuzeRij]) x.inert = false;
    }
  }

  await kiesVak(eerste[0]);
  return { save };
}
