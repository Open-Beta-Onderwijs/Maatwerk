// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › RTTI uitleg (step 45, decision 96; a modal opened from Toetsen until then): the
// RTTI uitleg and leeradvies texts per jaarlaag (`templates/rtti/`, C11). The admin picks the vak
// in the pane; a sectievoorzitter or -secretaris edits their own vak. The core refuses everyone
// else's write (`rights::check_rtti_write`).

import { confirmDialog } from '../../components/dialog';
import { CustomSelect } from '../../custom-select';
import { GRADE_BAR } from '../../domain/grade-colors';
import {
  SUBJECT_DISPLAY,
  defaultTabData,
  rttiExplFilePath,
  type AdviesData,
} from '../../domain/rapport';
import { rttiLabel } from '../../domain/rtti-names';
import { saveChangesDialog } from '../../components/dialog';
import type { SettingsContext, SettingsPage } from '../../components/settings-menu';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { el } from '../../utils/dom';
import { esc } from '../../utils/html';

interface Tab {
  label: string;
  fileKey: string;
  jaar: number;
}

type Bracket = 'laag' | 'midden' | 'hoog';

/** An element of the pane that is always there (built by buildTabHtml). */
function q<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  return root.querySelector(selector) as T;
}

const RTTI_CATS = ['R', 'T1', 'T2', 'I'] as const; // as domain/rtti-names.ts, typed as a tuple

const RTTI_PLACEHOLDERS: Record<(typeof RTTI_CATS)[number], Record<'uitleg' | Bracket, string>> = {
  R: {
    uitleg:
      'Bijvoorbeeld: Reproductievragen zijn vragen die je kunt beantwoorden door de tekst in het boek en de aantekeningen te leren en goed op te letten in de les.',
    laag: 'Bijvoorbeeld: Je hebt veel punten laten liggen op Reproductie. Maak tijdens de les nauwkeurigere aantekeningen en leer deze goed voor de volgende toets. Neem ook het boek nog een keer extra door. Zet hem op!',
    midden:
      "Bijvoorbeeld: Je laat nog wat punten liggen op Reproductie. Leer voor de volgende toets goed de aantekeningen en neem het boek nog eens door. Let's go!",
    hoog: 'Bijvoorbeeld: Je hebt goed gescoord op Reproductie! Ga zo door met de aantekeningen en het bestuderen van de tekst!',
  },
  T1: {
    uitleg:
      'Bijvoorbeeld: Trainingsvragen zijn vragen die erg lijken op de huiswerkopgaven, maar dan bijvoorbeeld met andere getallen. Je oefent door het huiswerk bij te houden.',
    laag: 'Bijvoorbeeld: Je hebt veel punten laten liggen op Training. Zorg dat je het huiswerk bijhoudt en oefen de standaardopgaven goed. Je kunt het!',
    midden:
      'Bijvoorbeeld: Je laat nog wat punten liggen op Training. Maak de oefenopgaven zorgvuldig en controleer je antwoorden. Tandje erbij!',
    hoog: 'Bijvoorbeeld: Je hebt goed gescoord op Training! Lekker blijven oefenen!',
  },
  T2: {
    uitleg:
      'Bijvoorbeeld: Transfervragen zijn lastigere vragen waarvoor je iets dat je hebt geleerd in een nieuwe context toe moet passen of twee dingen die je hebt geleerd samen moet gebruiken om een oplossing te vinden. Je oefent doordat je veel oefenopgaven maakt, zodat je je de stof echt eigen hebt gemaakt.',
    laag: 'Bijvoorbeeld: Je hebt veel punten laten liggen op Transfer. Maak extra oefenopgaven en probeer de stof vanuit verschillende invalshoeken te bekijken. Ga ervoor!',
    midden:
      'Bijvoorbeeld: Je laat nog wat punten liggen op Transfer. Oefen met gevarieerde opgaven om de stof echt eigen te maken. Ga ervoor!',
    hoog: 'Bijvoorbeeld: Je hebt goed gescoord op Transfer! Lekker bezig en scherp blijven!',
  },
  I: {
    uitleg:
      'Bijvoorbeeld: Inzichtvragen zijn lastige vragen in een nieuwe context, die je alleen kunt beantwoorden als je echt begrepen hebt hoe de stof werkt. Vaak kun je de vraag pas plaatsen nadat je uitvoerig met de stof hebt geoefend en goed hebt opgelet in de les.',
    laag: 'Bijvoorbeeld: Je hebt veel punten laten liggen op Inzicht. Let extra goed op in de les en probeer te begrijpen waarom dingen werken zoals ze werken. Je kunt meer dan je denkt!',
    midden:
      'Bijvoorbeeld: Je laat nog wat punten liggen op Inzicht. Probeer verbanden te leggen tussen de verschillende onderdelen van de stof. Goed bezig!',
    hoog: 'Bijvoorbeeld: Je hebt goed gescoord op Inzicht! Dat laat zien dat je de stof echt begrijpt. Ga zo door!',
  },
};

function buildTabs(subject: string): Tab[] {
  if (subject === 'wi') {
    return [
      { label: '1', fileKey: 'wi', jaar: 1 },
      { label: '2', fileKey: 'wi', jaar: 2 },
      { label: '3', fileKey: 'wi', jaar: 3 },
      { label: 'A4', fileKey: 'wisa', jaar: 4 },
      { label: 'A5', fileKey: 'wisa', jaar: 5 },
      { label: 'A6', fileKey: 'wisa', jaar: 6 },
      { label: 'B4', fileKey: 'wisb', jaar: 4 },
      { label: 'B5', fileKey: 'wisb', jaar: 5 },
      { label: 'B6', fileKey: 'wisb', jaar: 6 },
      { label: 'C4', fileKey: 'wisc', jaar: 4 },
      { label: 'C5', fileKey: 'wisc', jaar: 5 },
      { label: 'C6', fileKey: 'wisc', jaar: 6 },
      { label: 'D4', fileKey: 'wisd', jaar: 4 },
      { label: 'D5', fileKey: 'wisd', jaar: 5 },
      { label: 'D6', fileKey: 'wisd', jaar: 6 },
    ];
  }
  return [1, 2, 3, 4, 5, 6].map((j) => ({ label: String(j), fileKey: subject, jaar: j }));
}

function buildTabHtml(data: AdviesData, tabs: Tab[], activeTab: number): string {
  function copyBtnHtml(block: string): string {
    const targets = tabs
      .map((t, i) =>
        i !== activeTab ? `<button class="tog-btn" data-copy-tab="${i}">${t.label}</button>` : '',
      )
      .join('');
    return `
      <div class="rtti-copy-wrap">
        <button class="btn btn--secondary btn--sm" data-copy-open="${block}">Kopi\u00ebren naar\u2026</button>
        <div class="rtti-copy-popover hidden" data-copy-popover="${block}">
          <div class="rtti-copy-tab-grid">${targets}</div>
          <button class="btn btn--primary btn--sm" data-copy-confirm="${block}">Kopi\u00ebren</button>
        </div>
      </div>`;
  }

  const uitlegRows = RTTI_CATS.map(
    (cat) => `
    <tr>
      <td title="${rttiLabel(cat)}">${cat}</td>
      <td><textarea rows="3" data-uitleg="${cat}" placeholder="${RTTI_PLACEHOLDERS[cat].uitleg}">${esc(data.uitleg[cat])}</textarea></td>
    </tr>`,
  ).join('');

  const adviesRows = RTTI_CATS.filter((cat) => cat !== 'I')
    .map(
      (cat) => `
    <tr>
      <td title="${rttiLabel(cat)}">${cat}</td>
      <td><textarea rows="5" data-adv="${cat}-laag" placeholder="${RTTI_PLACEHOLDERS[cat].laag}">${esc(data.leeradvies[cat]?.laag)}</textarea></td>
      <td><textarea rows="5" data-adv="${cat}-midden" placeholder="${RTTI_PLACEHOLDERS[cat].midden}">${esc(data.leeradvies[cat]?.midden)}</textarea></td>
      <td><textarea rows="5" data-adv="${cat}-hoog" placeholder="${RTTI_PLACEHOLDERS[cat].hoog}">${esc(data.leeradvies[cat]?.hoog)}</textarea></td>
    </tr>`,
    )
    .join('');

  const sliderRows = RTTI_CATS.filter((cat) => cat !== 'I')
    .map((cat) => {
      const low = data.grenswaarden[cat]!.laag_midden;
      const high = data.grenswaarden[cat]!.midden_hoog;
      return `
    <div class="slider-row">
      <span class="slider-row-cat">${cat}</span>
      <div class="dual-slider-wrap" data-slider-group="${cat}">
        <div class="dual-slider-track" data-slider-track="${cat}"></div>
        <input type="range" min="0" max="100" step="5" value="${low}" data-slider="${cat}-low">
        <input type="range" min="0" max="100" step="5" value="${high}" data-slider="${cat}-high">
      </div>
      <span class="slider-labels" data-slider-labels="${cat}">${low}% / ${high}%</span>
    </div>`;
    })
    .join('');

  // Three cards (board 109, decision 172): a heading, a grey line, the actions right.
  const card = (title: string, line: string, actions: string, body: string) => `
    <section class="card inst-card">
      <div class="inst-card__head">
        <div class="inst-card__text"><h4 class="inst-card__title">${title}</h4><p class="inst-card__line">${line}</p></div>
        <div class="inst-card__actions">${actions}</div>
      </div>
      <div class="inst-card__body">${body}</div>
    </section>`;
  const fillBtn = (block: string) =>
    `<button type="button" class="btn btn--secondary btn--sm" data-fill="${block}">Standaardtekst invullen</button>`;
  return (
    card(
      'Uitleg RTTI-categorieën',
      'Staat op het leerlingrapport en de toetsanalyseformulieren.',
      fillBtn('uitleg') + copyBtnHtml('uitleg'),
      `<table class="rtti-uitleg-table">
        <thead><tr><th>Cat.</th><th>Tekst</th></tr></thead>
        <tbody>${uitlegRows}</tbody>
      </table>`,
    ) +
    card(
      'Leeradvies per scoregroep',
      'Tekst bij een lage, middelmatige en hoge score per categorie.',
      fillBtn('leeradvies') + copyBtnHtml('leeradvies'),
      `<table class="rtti-uitleg-table">
        <thead><tr><th>Cat.</th><th>Lage score</th><th>Middelmatig</th><th>Hoge score</th></tr></thead>
        <tbody>${adviesRows}</tbody>
      </table>`,
    ) +
    card(
      'Grenswaarden',
      'Vanaf welke score het middelmatige en het hoge advies geldt.',
      `<button type="button" class="btn btn--secondary btn--sm" data-grens-reset>Standaardwaarden herstellen</button>` +
        copyBtnHtml('grenswaarden'),
      sliderRows,
    )
  );
}

/** "Bijvoorbeeld: X" -> "X": the example text that "Standaardtekst invullen" puts in a field. */
export function exampleText(placeholder: string): string {
  return placeholder.replace(/^Bijvoorbeeld: /, '');
}

function updateSliderTrack(track: HTMLElement, labels: HTMLElement, low: number, high: number) {
  // Three-zone gradient: danger (low) → warning (mid) → success (high)
  const lo = Math.min(low, high);
  const hi = Math.max(low, high);
  track.style.background = `linear-gradient(to right,
    ${GRADE_BAR.fail} 0%, ${GRADE_BAR.fail} ${lo}%,
    ${GRADE_BAR.passLow} ${lo}%, ${GRADE_BAR.passLow} ${hi}%,
    ${GRADE_BAR.passHigh} ${hi}%, ${GRADE_BAR.passHigh} 100%)`;
  labels.textContent = `${lo}% / ${hi}%`;
}

function initDualSliders(el: HTMLElement) {
  for (const cat of RTTI_CATS.filter((c) => c !== 'I')) {
    const lowInput = q<HTMLInputElement>(el, `[data-slider="${cat}-low"]`);
    const highInput = q<HTMLInputElement>(el, `[data-slider="${cat}-high"]`);
    const track = q(el, `[data-slider-track="${cat}"]`);
    const labels = q(el, `[data-slider-labels="${cat}"]`);

    updateSliderTrack(track, labels, Number(lowInput.value), Number(highInput.value));

    lowInput.addEventListener('input', () => {
      updateSliderTrack(track, labels, Number(lowInput.value), Number(highInput.value));
    });
    highInput.addEventListener('input', () => {
      updateSliderTrack(track, labels, Number(lowInput.value), Number(highInput.value));
    });
  }
}

const VAKKEN = ['nat', 'bio', 'schk', 'wi'];

/** One vak's tabs as loaded: the data, the version each was read at, what is on disk. */
interface Loaded {
  tabs: Tab[];
  data: AdviesData[];
  hash: string[];
  saved: (string | null)[];
  unreadable: Set<number>;
}

/**
 * A stored file as the pane edits it: every block and category present (an older template may
 * lack the grenswaarden, rapport.ts T10), the grenswaarden whole numbers 0-100 (review 45 m3).
 */
export function normalTabData(data: Partial<AdviesData> | null): AdviesData {
  const base = defaultTabData();
  if (!data || typeof data !== 'object') return base;
  const out: AdviesData = {
    ...data,
    uitleg: { ...base.uitleg, ...(data.uitleg ?? {}) },
    leeradvies: { ...base.leeradvies },
    grenswaarden: { ...base.grenswaarden },
  };
  for (const cat of RTTI_CATS) {
    out.leeradvies[cat] = { ...base.leeradvies[cat]!, ...(data.leeradvies?.[cat] ?? {}) };
    const g = data.grenswaarden?.[cat];
    const num = (v: unknown, d: number) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : d;
    };
    const d = base.grenswaarden[cat]!;
    out.grenswaarden[cat] = {
      ...(g ?? {}),
      laag_midden: num(g?.laag_midden, d.laag_midden),
      midden_hoog: num(g?.midden_hoog, d.midden_hoog),
    };
  }
  for (const cat of RTTI_CATS) out.uitleg[cat] = String(out.uitleg[cat] ?? '');
  return out;
}

async function loadVak(vak: string): Promise<Loaded> {
  const tabs = buildTabs(vak);
  const loaded: Loaded = { tabs, data: [], hash: [], saved: [], unreadable: new Set() };
  // Each tab remembers the version it was loaded from, so saving cannot overwrite a change
  // another teacher made meanwhile (ADR-0003 C6). An unreadable file shows the defaults;
  // saving asks before replacing it (review 4a m4).
  await Promise.all(
    tabs.map(async (t, i) => {
      const relPath = rttiExplFilePath(t.fileKey, t.jaar);
      try {
        const { data, hash } = (await Store.loadVersioned(relPath)) as {
          data: AdviesData | null;
          hash: string;
        };
        loaded.data[i] = normalTabData(data);
        loaded.hash[i] = hash;
        loaded.saved[i] = data ? JSON.stringify(data) : null;
      } catch (e) {
        loaded.data[i] = defaultTabData();
        // The hash of the unreadable bytes: an explicit overwrite replaces exactly that file.
        const unreadable = (e as { unreadableHash?: string | null } | null)?.unreadableHash;
        loaded.hash[i] = unreadable ?? 'onleesbaar';
        loaded.saved[i] = null;
        loaded.unreadable.add(i);
      }
    }),
  );
  return loaded;
}

export interface RttiUitlegOptions {
  /** The vak of a sectievoorzitter or -secretaris (fixed); omitted: the admin picks it. */
  vak?: string;
}

/** Renders the RTTI uitleg item into `body`. */
export async function renderRttiUitleg(
  body: HTMLElement,
  ctx: SettingsContext,
  { vak: fixedVak }: RttiUitlegOptions = {},
): Promise<SettingsPage> {
  const active = Store.getActiveSubject() as string | null;
  let vak = fixedVak ?? (active && VAKKEN.includes(active) ? active : 'nat');
  let loaded = await loadVak(vak);
  let activeTab = 0;

  const top = el('div', 'rtti-pane__top');
  // Choosing the vak or the jaarlaag is not an edit.
  top.dataset.noDirty = '';
  let vakSelect: CustomSelect | null = null;
  if (!fixedVak) {
    const field = el('div', 'form-group rtti-pane__vak');
    const label = el('span', 'form-label', 'Vak');
    const host = el('div');
    host.id = 'rtti-uitleg-vak';
    field.append(label, host);
    top.append(field);
    vakSelect = new CustomSelect(host, { onChange: (next) => void switchVak(next) });
    vakSelect.setOptions(
      VAKKEN.map((v) => ({ value: v, label: (SUBJECT_DISPLAY as Record<string, string>)[v] ?? v })),
    );
    vakSelect.setValue(vak);
  }
  const tabRow = el('div', 'rtti-pane__tabs');
  tabRow.setAttribute('role', 'tablist');
  tabRow.setAttribute('aria-label', 'Jaarlaag');
  top.append(tabRow);
  const content = el('div', 'rtti-pane__content');
  content.id = 'rtti-uitleg-tab-content';
  body.replaceChildren(top, content);

  function buildTabButtons() {
    tabRow.replaceChildren(
      ...loaded.tabs.map((t, i) => {
        const b = el('button', 'tog-btn', t.label) as HTMLButtonElement;
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset.tab = String(i);
        b.setAttribute('aria-selected', String(i === activeTab));
        b.classList.toggle('selected', i === activeTab);
        return b;
      }),
    );
  }
  tabRow.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (!b) return;
    readCurrentTabIntoData(activeTab);
    activeTab = Number(b.dataset.tab);
    buildTabButtons();
    renderTab(activeTab);
  });

  async function switchVak(next: string) {
    if (next === vak) return;
    if (ctx.isDirty()) {
      // As leaving the page (decision 171): save, drop or stay.
      const choice = await saveChangesDialog('RTTI-uitleg');
      if (choice === 'cancel' || (choice === 'save' && !(await save()))) {
        vakSelect?.setValue(vak);
        return;
      }
    }
    vak = next;
    loaded = await loadVak(vak);
    activeTab = 0;
    ctx.markClean();
    buildTabButtons();
    renderTab(0);
  }

  function renderTab(idx: number) {
    content.innerHTML = buildTabHtml(loaded.data[idx]!, loaded.tabs, idx);
    initDualSliders(content);
    initCopyButtons(idx);
  }

  function initCopyButtons(srcIdx: number) {
    for (const block of ['uitleg', 'leeradvies', 'grenswaarden']) {
      const openBtn = q(content, `[data-copy-open="${block}"]`);
      const popover = q(content, `[data-copy-popover="${block}"]`);
      const confirmBtn = q(content, `[data-copy-confirm="${block}"]`);

      openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        content.querySelectorAll('.rtti-copy-popover').forEach((p) => {
          if (p !== popover) p.classList.add('hidden');
        });
        popover.classList.toggle('hidden');
      });

      confirmBtn.addEventListener('click', () => {
        readCurrentTabIntoData(srcIdx);
        const selected = [...popover.querySelectorAll<HTMLElement>('.tog-btn.selected')].map((b) =>
          Number(b.dataset.copyTab),
        );
        for (const destIdx of selected) {
          const dest = loaded.data[destIdx]!;
          const src = loaded.data[srcIdx]!;
          if (block === 'uitleg') dest.uitleg = structuredClone(src.uitleg);
          else if (block === 'leeradvies') dest.leeradvies = structuredClone(src.leeradvies);
          else dest.grenswaarden = structuredClone(src.grenswaarden);
        }
        popover.querySelectorAll('.tog-btn').forEach((b) => b.classList.remove('selected'));
        popover.classList.add('hidden');
        if (selected.length > 0) {
          ctx.markDirty();
          toast(
            `${block === 'uitleg' ? 'Uitleg' : block === 'leeradvies' ? 'Leeradvies' : 'Grenswaarden'} gekopieerd naar ${selected.length} tab${selected.length > 1 ? 's' : ''}.`,
            'success',
          );
        }
      });

      popover.querySelectorAll('.tog-btn[data-copy-tab]').forEach((b) => {
        b.addEventListener('click', () => b.classList.toggle('selected'));
      });
    }
  }
  // "Standaardtekst invullen" and "Standaardwaarden herstellen" (decision 172): the example
  // texts into the empty fields, every slider to the default; saved with the save bar.
  content.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const fill = target.closest<HTMLElement>('[data-fill]');
    if (fill) {
      const selector = fill.dataset.fill === 'uitleg' ? '[data-uitleg]' : '[data-adv]';
      let filled = 0;
      content.querySelectorAll<HTMLTextAreaElement>(`textarea${selector}`).forEach((t) => {
        if (t.value.trim()) return;
        t.value = exampleText(t.placeholder);
        filled++;
      });
      if (filled) ctx.markDirty();
      else toast('Alle velden zijn al ingevuld.', 'info');
      return;
    }
    if (target.closest('[data-grens-reset]')) {
      const defaults = defaultTabData().grenswaarden;
      for (const cat of RTTI_CATS) {
        const d = defaults[cat];
        if (cat === 'I' || !d) continue;
        for (const [end, v] of [
          ['low', d.laag_midden],
          ['high', d.midden_hoog],
        ] as const) {
          const input = q<HTMLInputElement>(content, `[data-slider="${cat}-${end}"]`);
          input.value = String(v);
          // Redraws the track and its labels.
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      ctx.markDirty();
    }
  });
  // Close the copy popovers on a click outside them (one listener: the content is redrawn).
  content.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.rtti-copy-wrap')) {
      content.querySelectorAll('.rtti-copy-popover').forEach((p) => p.classList.add('hidden'));
    }
  });

  function readCurrentTabIntoData(idx: number) {
    const value = (selector: string) => q<HTMLInputElement>(content, selector).value;
    const data = loaded.data[idx]!;
    for (const cat of RTTI_CATS) {
      data.uitleg[cat] = value(`[data-uitleg="${cat}"]`);
      if (cat !== 'I') {
        for (const score of ['laag', 'midden', 'hoog'] as const) {
          data.leeradvies[cat]![score] = value(`[data-adv="${cat}-${score}"]`);
        }
        data.grenswaarden[cat]!.laag_midden = Number(value(`[data-slider="${cat}-low"]`));
        data.grenswaarden[cat]!.midden_hoog = Number(value(`[data-slider="${cat}-high"]`));
      }
    }
  }

  /** Saves the vak's changed jaarlagen; false when one did not save. */
  async function save(): Promise<boolean> {
    readCurrentTabIntoData(activeTab);
    // This vak's state, also when something changes meanwhile (review 45 m2); the vak and the
    // jaarlaag cannot change while it saves.
    const l = loaded;
    const { tabs } = l;
    vakSelect?.setDisabled(true);
    tabRow.inert = true;
    // Unchanged tabs whose file exists are skipped, so they cannot conflict. A missing file is
    // still written, as in the reference: the rapport falls back from a missing variant file
    // to the subject file. Review 4a m4: an unreadable file is replaced only when asked.
    let skip = new Set<number>();
    if (l.unreadable.size) {
      const names = [...l.unreadable].map((i) => `tabblad ${tabs[i]!.label}`).join(', ');
      const overwrite = await confirmDialog(
        `Het bestand van ${names} is onleesbaar (beschadigd of half gesynchroniseerd). ` +
          'Overschrijven met wat je hier ziet? Anders worden alleen de andere tabbladen opgeslagen.',
        { title: 'Onleesbaar bestand', okLabel: 'Overschrijven', danger: true },
      );
      if (!overwrite) skip = new Set(l.unreadable);
    }
    const results = await Promise.allSettled(
      tabs.map(async (t, i) => {
        if (skip.has(i)) return;
        const json = JSON.stringify(l.data[i]);
        if (l.saved[i] !== null && l.saved[i] === json) return;
        const relPath = rttiExplFilePath(t.fileKey, t.jaar);
        l.hash[i] = (await Store.saveVersioned(relPath, l.data[i], l.hash[i])) as string;
        l.saved[i] = json;
        l.unreadable.delete(i);
      }),
    );
    vakSelect?.setDisabled(false);
    tabRow.inert = false;
    const failed = tabs.filter((_, i) => results[i]!.status === 'rejected');
    const reasons = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    if (failed.length === 0) {
      toast('Instellingen opgeslagen.', 'success');
      return true;
    }
    if (reasons.some((r) => (r as { code?: string } | null)?.code === 'conflict')) {
      const names = failed.map((t) => `tabblad ${t.label}`).join(', ');
      toast(
        `Niet opgeslagen: ${names}. Iemand anders heeft dit intussen gewijzigd ` +
          '(of het bestand is onleesbaar). De andere tabbladen zijn wel opgeslagen. ' +
          'Open Instellingen opnieuw om de nieuwste versie te zien.',
        'error',
      );
    } else {
      const reason = reasons[0];
      toast(
        reason instanceof Error ? `Niet opgeslagen: ${reason.message}` : 'Fout bij opslaan.',
        'error',
      );
    }
    return false;
  }

  buildTabButtons();
  renderTab(0);
  return { save };
}
