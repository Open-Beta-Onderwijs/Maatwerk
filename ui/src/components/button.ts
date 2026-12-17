// SPDX-License-Identifier: AGPL-3.0-or-later

// Busy state of a .btn (design spec 3.1): spinner plus a label such as
// "Bezig…", disabled while busy, the original label back afterwards. `runSave` is the one way a
// save button runs its save (review 1.0 M9).

/** The button's own content while it is busy (icons included, review 13 n6). */
const idle = new WeakMap<HTMLButtonElement, Node[]>();

export function setBusy(btn: HTMLButtonElement, busy: boolean, label = 'Bezig…'): void {
  if (busy) {
    if (btn.getAttribute('aria-busy') === 'true') return;
    idle.set(btn, [...btn.childNodes]);
    btn.setAttribute('aria-busy', 'true');
    btn.disabled = true;
    btn.textContent = label;
  } else {
    if (btn.getAttribute('aria-busy') !== 'true') return;
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
    const nodes = idle.get(btn);
    if (nodes) btn.replaceChildren(...nodes);
    idle.delete(btn);
  }
}

/**
 * How a failed save is reported: shell/save-errors.ts `reportSaveError`, installed by
 * shell/notices.ts. Not imported here: that module reaches the Store and the grade rules'
 * WebAssembly, which must not load with the dialogs before the splash can report a failure.
 */
let saveReporter: (error: unknown) => void = (e) => console.error('[save]', e);

export function setSaveReporter(report: (error: unknown) => void): void {
  saveReporter = report;
}

/** Reports a failed save through the installed reporter (a red toast in the app). */
export function reportSave(error: unknown): void {
  saveReporter(error);
}

export interface SaveOptions {
  /** The busy label (default "Bezig…"). */
  label?: string;
  /** Puts the form back as it was before the refused save (an old value, a step). */
  onRefused?: (error: unknown) => void;
  /** Shows the failure; default: `reportSave` (a red toast). */
  report?: (error: unknown) => void;
}

/**
 * Runs a save from `btn`: nothing while the previous click's save still runs (a double click
 * saves once), the button busy meanwhile; a refusal restores the form (`onRefused`) and is
 * reported in Dutch. True when `action` finished, false when it was skipped or failed.
 */
export async function runSave(
  btn: HTMLButtonElement,
  action: () => Promise<unknown>,
  { label, onRefused, report = reportSave }: SaveOptions = {},
): Promise<boolean> {
  if (btn.getAttribute('aria-busy') === 'true') return false;
  setBusy(btn, true, label);
  try {
    await action();
    return true;
  } catch (e) {
    onRefused?.(e);
    report(e);
    return false;
  } finally {
    setBusy(btn, false);
  }
}
