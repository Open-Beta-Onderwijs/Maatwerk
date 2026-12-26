// SPDX-License-Identifier: AGPL-3.0-or-later

// The popover "Onderwerp kiezen" (design spec 4.11, board 143 A; M5 decisions 38, 45, 46, 139):
// first what the leerlijn has for the jaarlaag and periode, then every subdomein with its
// onderwerpen, with search. A tick counts at once; Escape or a click elsewhere closes it.

import { userMessage } from '../bridge/errors';
import { trapModal } from '../components/focus-trap';
import {
  type Keuze,
  type KeuzeVak,
  soortenTekst,
  uitLeerlijn,
  zoekt,
} from '../domain/onderwerp-keuze';
import { vakNaam } from '../domain/vakken';
import type { OnderwerpStand } from '../store/onderwerpen';
import { h } from '../utils/dom';

/** `deels`: some of the chosen questions have it. */
type KeuzeStand = 'aan' | 'uit' | 'deels';

export interface KiezerOpties {
  /** The button that opened it; the popover stands under it and gives the focus back. */
  anker: HTMLElement;
  /** Where it goes in the page: the dialog, so that it belongs to it. */
  in: HTMLElement;
  /** `Onderwerp kiezen voor vraag II3`. */
  naam: string;
  /** Empty: every jaarlaag. */
  jaarlagen: readonly string[];
  /** Null: none, so the whole year. */
  periode: number | null;
  /** Said when there is no vak to choose from. */
  zonderVak: string;
  laad: () => Promise<OnderwerpStand>;
  stand: (k: Keuze, van: OnderwerpStand) => KeuzeStand;
  zet: (k: Keuze, aan: boolean, van: OnderwerpStand) => void;
}

const MAKERS = 'De voorzitter of secretaris van de sectie, of de beheerder,';

/** `Natuurkunde havo en vwo`. */
const lijstNaam = (vak: string, soorten: readonly string[]) =>
  `${vakNaam(vak)} ${soortenTekst(soorten)}`.trim();

/** What a vak has no list or leerlijn for, and who can do something about it. */
function meldingenVan(v: KeuzeVak): string[] {
  const mist = (hoe: (b: KeuzeVak['bronnen'][number]) => boolean) =>
    v.bronnen.filter(hoe).map((b) => b.soorten[0] ?? '');
  const uit: string[] = [];
  const leeg = mist((b) => !b.lijst.onderwerpen.some((o) => !o.archief));
  if (leeg.length) {
    const kan = v.plekken.length ? ' Je kunt nu alleen een heel subdomein kiezen.' : '';
    uit.push(
      `Er zijn nog geen onderwerpen voor ${lijstNaam(v.vak, leeg)}.${kan} ${MAKERS} vult ze in bij Instellingen › Eindtermen.`,
    );
  }
  // One thing at a time: a leerlijn starts with onderwerpen.
  const zonder = mist(
    (b) => !b.plan.hoofdstukken.length && b.lijst.onderwerpen.some((o) => !o.archief),
  );
  if (zonder.length && v.plekken.length)
    uit.push(
      `Er is nog geen leerlijn voor ${lijstNaam(v.vak, zonder)}. ${MAKERS} maakt die bij Instellingen › Doorlopende leerlijn.`,
    );
  return uit;
}

interface Groep {
  kop: string;
  leerlijn: boolean;
  eigen: boolean;
  /** The heading does not say the subdomein, so every line does. */
  metCode?: boolean;
  keuzes: Keuze[];
  /** Said when nothing stands there. */
  leeg?: string;
  /** The name of the vak, above its first group. */
  vak?: string;
}

function groepenVan(v: KeuzeVak, o: KiezerOpties, meer: boolean): Groep[] {
  if (!v.plekken.length) return [];
  const klassen = o.jaarlagen.length % ALLE_KLASSEN ? klassenTekst(o.jaarlagen) : 'alle klassen';
  const wanneer = `${klassen}${o.periode === null ? '' : ` · periode ${o.periode}`}`;
  const groepen: Groep[] = [];
  if (v.bronnen.some((b) => b.plan.hoofdstukken.length))
    groepen.push({
      kop: `In de leerlijn: ${wanneer}`,
      leerlijn: true,
      eigen: false,
      metCode: true,
      keuzes: uitLeerlijn(v, o.periode),
      leeg: 'Hier staat niets in de leerlijn.',
    });
  for (const p of v.plekken.filter((x) => x.onderwerpen.length))
    groepen.push({
      kop: `${p.heel.code} ${p.heel.naam}`,
      leerlijn: false,
      eigen: p.heel.eigen,
      keuzes: [p.heel, ...p.onderwerpen],
    });
  // One line each, after what the sectie filled in: a programme starts with fifteen of these.
  const zonder = v.plekken.filter((x) => !x.onderwerpen.length).map((p) => p.heel);
  if (zonder.length)
    groepen.push({
      kop: 'Hele subdomeinen zonder onderwerpen',
      leerlijn: false,
      eigen: false,
      metCode: true,
      keuzes: zonder,
    });
  if (meer && groepen[0]) groepen[0].vak = vakNaam(v.vak);
  return groepen;
}

const ALLE_KLASSEN = 6;
/** `klas 4`, `klas 3 en 4`, `klas 3, 4 en 5`. */
const klassenTekst = (jaarlagen: readonly string[]): string =>
  `klas ${jaarlagen.length < 2 ? jaarlagen.join() : `${jaarlagen.slice(0, -1).join(', ')} en ${jaarlagen.at(-1)}`}`;

const heelTekst = (k: Keuze) => `Heel ${k.soort} ${k.code}`;

let open: { anker: HTMLElement; sluit: () => void } | null = null;
let teller = 0;

export function sluitOnderwerpKiezer(): void {
  open?.sluit();
}

export function openOnderwerpKiezer(o: KiezerOpties): void {
  const zelfde = open?.anker === o.anker;
  sluitOnderwerpKiezer();
  if (zelfde) return;

  const nr = ++teller;
  const zoek = h('input', {
    type: 'text',
    class: 'ow-kiezer__zoek',
    'aria-label': 'Zoek onderwerp',
    placeholder: 'Zoek onderwerp of subdomein…',
    autocomplete: 'off',
  });
  const lijst = h('div', { class: 'ow-kiezer__lijst' });
  const stil = h('p', { class: 'et-stil', role: 'status' });
  const el = h(
    'div',
    { class: 'ow-kiezer', role: 'dialog', 'aria-label': o.naam },
    h('div', { class: 'ow-kiezer__kop' }, zoek),
    lijst,
    stil,
  );

  /** Shows the ticks as they are, also of what stands there twice. */
  let ververs = () => {};

  function vul(van: OnderwerpStand): void {
    const { vakken } = van.onderwerpen;
    const vinkjes: [HTMLInputElement, Keuze][] = [];
    ververs = () => {
      for (const [box, k] of vinkjes) {
        const s = o.stand(k, van);
        box.checked = s === 'aan';
        box.indeterminate = s === 'deels';
      }
    };
    const regel = (k: Keuze, g: Groep) => {
      const box = h('input', { type: 'checkbox' });
      box.addEventListener('change', () => {
        o.zet(k, box.checked, van);
        // The popover stays where it is, also when the button moves: the next tick is under the mouse.
        ververs();
      });
      vinkjes.push([box, k]);
      const heel = k.soort !== 'onderwerp';
      const zegHeel = heel && (g.leerlijn || !g.metCode);
      const tekst = !zegHeel ? k.naam : heelTekst(k) + (g.metCode ? ` ${k.naam}` : '');
      const rij = h(
        'label',
        { class: `ow-kiezer__regel${zegHeel ? ' ow-kiezer__regel--heel' : ''}` },
        box,
        h(
          'span',
          { class: 'ow-kiezer__naam' },
          !zegHeel && g.metCode && k.code ? h('b', {}, `${k.code} `) : null,
          tekst,
        ),
        k.label ? h('span', { class: 'ow-kiezer__soort' }, k.label) : null,
      );
      return { rij, past: (s: string) => zoekt(s, g.kop, k.code, k.naam, heel ? 'heel' : '') };
    };

    const blokken = vakken.flatMap((v) => {
      const alle = groepenVan(v, o, vakken.length > 1).map((g, i) => {
        const id = `ow-kop-${nr}-${v.vak}-${i}`;
        const regels = g.keuzes.map((k) => regel(k, g));
        const cls = g.leerlijn
          ? ' ow-kiezer__groep--leerlijn'
          : g.eigen
            ? ' ow-kiezer__groep--eigen'
            : '';
        const vak = g.vak === undefined ? null : h('p', { class: 'ow-kiezer__vak' }, g.vak);
        const groep = h(
          'div',
          { class: `ow-kiezer__groep${cls}`, role: 'group', 'aria-labelledby': id },
          h('p', { class: 'ow-kiezer__titel', id }, g.kop),
          regels.length ? null : h('p', { class: 'ow-kiezer__tekst' }, g.leeg ?? ''),
          ...regels.map((r) => r.rij),
        );
        return { vak, groep, regels };
      });
      return alle;
    });
    const niets = h('p', { class: 'ow-kiezer__tekst', hidden: true });
    const meldingen = [
      ...van.fouten.map(
        (f) => `De lijst van ${lijstNaam(f.vak, [f.soort])} kan niet worden geopend. ${f.tekst}`,
      ),
      ...vakken.flatMap(meldingenVan),
    ];
    if (!vakken.length && !meldingen.length) meldingen.push(o.zonderVak);
    lijst.replaceChildren(
      ...meldingen.map((m) => h('p', { class: 'ow-kiezer__melding' }, m)),
      niets,
      ...blokken.flatMap((b) => (b.vak ? [b.vak, b.groep] : [b.groep])),
    );

    const filter = () => {
      const s = zoek.value.trim();
      const gevonden = new Set<HTMLElement>();
      for (const { groep, regels } of blokken) {
        let n = 0;
        for (const r of regels) {
          const past = !s || r.past(s);
          r.rij.hidden = !past;
          if (past && s) gevonden.add(r.rij);
          if (past) n++;
        }
        groep.hidden = !!s && n === 0;
      }
      // The name of a vak goes with its groups.
      for (const p of lijst.querySelectorAll<HTMLElement>('.ow-kiezer__vak')) {
        let x = p.nextElementSibling;
        let zicht = false;
        for (; x && !x.matches('.ow-kiezer__vak'); x = x.nextElementSibling)
          zicht ||= !(x as HTMLElement).hidden;
        p.hidden = !zicht;
      }
      niets.hidden = !s || gevonden.size > 0;
      niets.textContent = niets.hidden ? '' : `Niets gevonden voor "${s}".`;
      stil.textContent = !s ? '' : gevonden.size ? `${gevonden.size} gevonden` : niets.textContent;
      lijst.scrollTop = 0;
    };
    zoek.addEventListener('input', filter);
    filter();
    ververs();
  }

  /** Under the button, or above it where there is more room; within the window. */
  const plaats = (): boolean => {
    const r = o.anker.getBoundingClientRect();
    if (!o.anker.isConnected || r.bottom < 0 || r.top > window.innerHeight || !r.width)
      return false;
    const onder = window.innerHeight - r.bottom - 12;
    const boven = r.top - 12;
    const op = onder < 430 && boven > onder;
    const hoog = Math.min(430, op ? boven : onder);
    el.style.maxHeight = `${hoog}px`;
    el.style.top = op ? '' : `${r.bottom + 4}px`;
    el.style.bottom = op ? `${window.innerHeight - r.top + 4}px` : '';
    el.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - el.offsetWidth - 8))}px`;
    return true;
  };

  // The arrow keys go through the rows, from the search field too.
  el.addEventListener('keydown', (e) => {
    const stap = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Enter' && e.target === zoek) e.preventDefault();
    if (!stap) return;
    e.preventDefault();
    const rijen = [...lijst.querySelectorAll<HTMLInputElement>('input')].filter(
      (x) => x.offsetParent !== null,
    );
    const nu = rijen.indexOf(document.activeElement as HTMLInputElement);
    if (nu + stap < 0) zoek.focus();
    else rijen[Math.min(nu + stap, rijen.length - 1)]?.focus();
  });

  const buiten = (e: MouseEvent) => {
    const t = e.target as Node;
    if (!el.contains(t) && !o.anker.contains(t)) sluit();
  };
  const volg = (e: Event) => {
    if (e.target instanceof Node && el.contains(e.target)) return;
    if (!plaats()) sluit();
  };
  const sluit = () => {
    if (open?.sluit !== sluit) return;
    open = null;
    document.removeEventListener('mousedown', buiten, true);
    window.removeEventListener('resize', volg);
    window.removeEventListener('scroll', volg, true);
    o.anker.setAttribute('aria-expanded', 'false');
    o.anker.classList.remove('active');
    el.remove();
    los();
  };

  lijst.append(h('p', { class: 'ow-kiezer__tekst' }, 'Laden…'));
  o.in.append(el);
  o.anker.setAttribute('aria-expanded', 'true');
  o.anker.classList.add('active');
  plaats();
  // Without a click before it (keyboard) the button has the focus, and it gets it back.
  o.anker.focus();
  const los = trapModal(el, sluit, zoek);
  document.addEventListener('mousedown', buiten, true);
  window.addEventListener('resize', volg);
  window.addEventListener('scroll', volg, true);
  open = { anker: o.anker, sluit };

  o.laad().then(
    (van) => el.isConnected && vul(van),
    (e: unknown) => {
      if (el.isConnected)
        lijst.replaceChildren(
          h('p', { class: 'ow-kiezer__melding', role: 'alert' }, userMessage(e)),
        );
    },
  );
}
