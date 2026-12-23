// SPDX-License-Identifier: AGPL-3.0-or-later

// The `instellingen.json` items of Instellingen (Step 7b; menu items since step 45): the snapshot
// interval and how many snapshots are kept (maatwerk-core::snapshots), since Step 8b the editor's
// compile time limit (maatwerk-core::typst_svc::EditorSettings, ADR-0002 section 12), since step
// 32c the school's AI switch (`ai.enabled`), and since step 38 the Cijfergemiddelden
// (`gemiddelden`, gemiddelden.ts). The app that starts first after the interval writes
// `snapshots/<datum tijd>.zip` in the background; restoring the whole folder is a manual step
// (docs/admin-procedures.md section 4). Since step 53b each page saves its own fields with the save bar.

import type { MaatwerkApi, SnapshotEntry } from '../../bridge/api';
import { userMessage } from '../../bridge/errors';
import { switchControl } from '../../components/switch';
import {
  SNAPSHOT_DEFAULTS,
  SNAPSHOT_LIMITS,
  snapshotSettings,
  type SnapshotSettings,
} from '../../domain/snapshot-settings';
import type { Toast } from '../../shell/toast';
import { el } from '../../utils/dom';
import { cardButton, formRow, settingsCard } from './card';
import { gemiddeldenCard } from './gemiddelden';

export { SNAPSHOT_DEFAULTS, snapshotSettings, type SnapshotSettings };
const LIMITS = SNAPSHOT_LIMITS;

/** EditorSettings: `editor.compileTimeoutSeconds`, whole seconds. */
const COMPILE_TIMEOUT_DEFAULT = 30;
const COMPILE_TIMEOUT_LIMITS: [number, number] = [2, 300];

/** The compile time limit in `instellingen.json`, or the default when missing or out of range. */
export function compileTimeoutSeconds(instellingen: unknown): number {
  const v = (instellingen as { editor?: Record<string, unknown> } | null)?.editor
    ?.compileTimeoutSeconds;
  const [min, max] = COMPILE_TIMEOUT_LIMITS;
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    ? v
    : COMPILE_TIMEOUT_DEFAULT;
}

/** The school's AI switch (`ai.enabled`, step 32c): on unless it is `false` (maatwerk_core::ai::school). */
export function aiSchoolEnabled(instellingen: unknown): boolean {
  const ai = (instellingen as { ai?: { enabled?: unknown } } | null)?.ai;
  return ai?.enabled !== false;
}

/** Dutch problem with a value typed in the form, or null. */
export function settingProblem(
  key: keyof SnapshotSettings | 'compileTimeoutSeconds',
  raw: string,
): string | null {
  const [min, max] = key === 'compileTimeoutSeconds' ? COMPILE_TIMEOUT_LIMITS : LIMITS[key];
  const n = Number(raw.trim());
  if (!/^\d+$/.test(raw.trim()) || n < min || n > max) {
    return `Vul een heel getal van ${min} tot en met ${max} in.`;
  }
  return null;
}

/** `2026-10-31 0815.zip` -> `31-10-2026 08:15`. */
export function snapshotLabel(name: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})(\d{2})/.exec(name);
  return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}` : name;
}

const FIELDS: { key: keyof SnapshotSettings; label: string; unit: string }[] = [
  { key: 'intervalHours', label: 'Nieuwe snapshot na', unit: 'uur' },
  { key: 'daily', label: 'dagelijkse', unit: 'dagen' },
  { key: 'weekly', label: 'wekelijkse', unit: 'weken' },
  { key: 'monthly', label: 'maandelijkse', unit: 'maanden' },
];

const TIMEOUT_LABEL = 'Tijdslimiet compileren';

/** A number field with its unit inside (board 12). */
function unitInput(
  id: string,
  unit: string,
  value: number,
  [min, max]: [number, number],
): { wrap: HTMLElement; input: HTMLInputElement } {
  const wrap = el('span', 'unit-input');
  const input = document.createElement('input');
  input.id = id;
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = String(min);
  input.max = String(max);
  input.value = String(value);
  wrap.append(input, el('span', 'unit-input__unit', unit));
  return { wrap, input };
}

/** The `instellingen.json` pages (step 53b, decision 170). */
export type InstellingenPageId = 'gemiddelden' | 'snapshots' | 'programma';

export interface InstellingenPart {
  /** The page's cards. */
  cards: HTMLElement[];
  /** The top-level fields of `instellingen.json` the page writes (review 53b M1). */
  keys: string[];
  /** The page's fields merged into `instellingen`, or a problem with the input to focus. */
  collect(
    instellingen: Record<string, unknown>,
  ): { data: Record<string, unknown> } | { problem: string; input: HTMLInputElement };
}

/** Snapshots: "Automatisch maken en bewaren", the interval and the three retention fields. */
function snapshotPart(instellingen: Record<string, unknown> | null): InstellingenPart {
  const current = snapshotSettings(instellingen);
  const inputs = new Map<keyof SnapshotSettings, HTMLInputElement>();
  const field = (key: keyof SnapshotSettings) => {
    const f = FIELDS.find((x) => x.key === key)!;
    const { wrap, input } = unitInput(`inst-${key}`, f.unit, current[key], LIMITS[key]);
    inputs.set(key, input);
    return wrap;
  };
  const { card, body } = settingsCard({ title: 'Automatisch maken en bewaren' });
  body.append(
    formRow('Nieuwe snapshot na', field('intervalHours'), {
      forId: 'inst-intervalHours',
      hint: 'De eerste Maatwerk die daarna start, maakt op de achtergrond een snapshot.',
    }),
  );
  // The three retention fields on one row (board 109).
  const keep = el('div', 'inst-keep');
  for (const key of ['daily', 'weekly', 'monthly'] as const) {
    const lab = el('label', 'inst-keep__item');
    lab.append(
      el('span', 'inst-keep__label', FIELDS.find((x) => x.key === key)!.label),
      field(key),
    );
    keep.append(lab);
  }
  body.append(formRow('Bewaren', keep));
  return {
    cards: [card],
    keys: ['snapshots'],
    collect(instellingen) {
      const next: Partial<SnapshotSettings> = {};
      for (const f of FIELDS) {
        const input = inputs.get(f.key)!;
        const problem = settingProblem(f.key, input.value);
        const label = f.key === 'intervalHours' ? f.label : `Bewaar ${f.label}`;
        if (problem) return { problem: `${label}: ${problem}`, input };
        next[f.key] = Number(input.value.trim());
      }
      return { data: { ...instellingen, snapshots: { ...current, ...next } } };
    },
  };
}

/** Editor en AI: the compile time limit and the school's AI switch. */
function programmaPart(instellingen: Record<string, unknown> | null): InstellingenPart {
  const editor = settingsCard({ title: 'Editor' });
  const { wrap, input: timeoutInput } = unitInput(
    'inst-compileTimeoutSeconds',
    'seconden',
    compileTimeoutSeconds(instellingen),
    COMPILE_TIMEOUT_LIMITS,
  );
  editor.body.append(
    formRow(TIMEOUT_LABEL, wrap, {
      forId: 'inst-compileTimeoutSeconds',
      hint:
        'Duurt een opdracht langer, dan stopt de editor met een melding. Standaard ' +
        `${COMPILE_TIMEOUT_DEFAULT}; geldt voor editors die daarna openen.`,
    }),
  );
  // AI-assistent (board 62, decision 73): the switch for every teacher of the school.
  const ai = settingsCard({ title: 'AI-assistent', className: 'inst-ai' });
  const aiSwitch = switchControl({
    id: 'inst-ai-enabled',
    label: 'Docenten mogen AI gebruiken',
    hint:
      'Een AI-programma op de eigen computer, met een eigen account of abonnement. Alleen de ' +
      'opdracht en de gekozen context gaan mee, nooit leerlinggegevens. Uit: de AI-balk, de ' +
      'AI-optie bij Opdracht toevoegen en ‘Laat AI dit oplossen’ verdwijnen voor iedereen.',
    checked: aiSchoolEnabled(instellingen),
  });
  ai.body.append(aiSwitch.element);
  return {
    cards: [editor.card, ai.card],
    keys: ['editor', 'ai'],
    collect(instellingen) {
      const problem = settingProblem('compileTimeoutSeconds', timeoutInput.value);
      if (problem) return { problem: `${TIMEOUT_LABEL}: ${problem}`, input: timeoutInput };
      return {
        data: {
          ...instellingen,
          editor: {
            ...((instellingen.editor as Record<string, unknown> | undefined) ?? {}),
            compileTimeoutSeconds: Number(timeoutInput.value.trim()),
          },
          // Additive (step 32c): other fields under `ai` are kept.
          ai: {
            ...((instellingen.ai as Record<string, unknown> | undefined) ?? {}),
            enabled: aiSwitch.checked(),
          },
        },
      };
    },
  };
}

/** Cijfergemiddelden (board 64, decisions 91-93). */
function gemiddeldenPart(instellingen: Record<string, unknown> | null): InstellingenPart {
  const gemiddelden = gemiddeldenCard(instellingen);
  return {
    cards: [gemiddelden.element],
    keys: ['gemiddelden'],
    collect: (instellingen) => ({ data: { ...instellingen, gemiddelden: gemiddelden.value() } }),
  };
}

/** The cards of one `instellingen.json` page, filled from `instellingen`. */
export function instellingenPart(
  page: InstellingenPageId,
  instellingen: Record<string, unknown> | null,
): InstellingenPart {
  if (page === 'snapshots') return snapshotPart(instellingen);
  if (page === 'programma') return programmaPart(instellingen);
  return gemiddeldenPart(instellingen);
}

type SnapshotApi = Pick<MaatwerkApi, 'listSnapshots' | 'openDataFolder'>;

/** Aanwezige snapshots: the snapshots there are, with their kind, and "Map openen". */
export async function snapshotListCard(api: SnapshotApi, toast: Toast): Promise<HTMLElement> {
  const snapshots = await api.listSnapshots().catch(() => [] as SnapshotEntry[]);
  const openBtn = cardButton('Map openen');
  openBtn.addEventListener('click', async () => {
    const problem = await api.openDataFolder('snapshots').then(
      () => '',
      (e: unknown) => userMessage(e),
    );
    if (problem) toast(`Map openen mislukt: ${problem}`, 'error');
  });
  const { card, body } = settingsCard({
    title: 'Aanwezige snapshots',
    line: `${snapshots.length} ${snapshots.length === 1 ? 'snapshot' : 'snapshots'}`,
    actions: [openBtn],
    className: 'inst-snapshots',
  });
  if (snapshots.length) {
    // The kind comes from maatwerk-core::snapshots::kinds (review 26-28 m6).
    const table = el('table', 'inst-table snapshot-list');
    table.innerHTML =
      '<thead><tr><th scope="col">Gemaakt</th><th scope="col">Soort</th></tr></thead>';
    const tbody = el('tbody');
    for (const { name, kind } of snapshots) {
      const tr = el('tr');
      tr.append(
        el('td', 'snapshot-date', snapshotLabel(name)),
        el('td', 'snapshot-kind', kind ?? ''),
      );
      tbody.append(tr);
    }
    table.append(tbody);
    body.append(table);
  } else {
    body.append(el('p', 'hint', 'Nog geen snapshots.'));
  }
  return card;
}
