// SPDX-License-Identifier: AGPL-3.0-or-later

// First run (step 16a): no data folder is set, chosen or beside the program, so the teacher
// chooses it. The choice is stored on this PC only (local-config.json), then the app restarts
// and opens the folder. A macOS .app cannot keep its data beside itself, so on a Mac this is
// how every PC starts. Not in the reference (it always used data/ beside the exe).

import type { MaatwerkApi } from '../bridge/api';
import { confirmDialog } from '../components/dialog';
import { el } from '../utils/dom';

type ChooseApi = Pick<MaatwerkApi, 'chooseDataFolder' | 'startNewDataFolder' | 'restartApp'>;

export const CHOOSE_TEXT = {
  title: 'Kies de gegevensmap',
  intro:
    'Maatwerk bewaart toetsen, scores en leerlingen in een gedeelde gegevensmap, meestal in ' +
    'OneDrive of een andere map die de sectie deelt. Kies die map: de map met config.json ' +
    'erin, of de map waarin de map data staat.',
  firstUse:
    'Begint de sectie net met Maatwerk? Kies dan een lege map; Maatwerk vraagt eerst of je ' +
    'daar nieuwe gegevens wilt beginnen.',
  syncing:
    'Op een nieuwe computer: wacht tot OneDrive de gedeelde map helemaal heeft ' +
    'gesynchroniseerd. Een map die nog synchroniseert, lijkt leeg.',
  emptyTitle: 'Lege map',
  emptyQuestion: (dir: string) =>
    `De map ${dir} is leeg. Nieuwe gegevens beginnen voor een sectie die net met Maatwerk ` +
    'begint? Is dit de gedeelde map van je sectie, dan is OneDrive er nog mee bezig: kies dan ' +
    'Annuleren, wacht tot de map klaar is met synchroniseren en kies hem opnieuw.',
  emptyOk: 'Nieuwe gegevens beginnen',
  emptyCancelled:
    'Er is niets opgeslagen. Wacht tot OneDrive klaar is met synchroniseren en kies de map ' +
    'opnieuw.',
  local: 'Deze keuze geldt alleen voor deze computer.',
  button: 'Map kiezen…',
  restarting: (dir: string) => `Gegevensmap: ${dir}. Maatwerk start opnieuw…`,
} as const;

/** Asks whether to start a new school in the empty folder `dir` (review 1.0 M1). */
function confirmNewFolder(dir: string): Promise<boolean> {
  return confirmDialog(CHOOSE_TEXT.emptyQuestion(dir), {
    title: CHOOSE_TEXT.emptyTitle,
    okLabel: CHOOSE_TEXT.emptyOk,
  });
}

function showError(status: HTMLElement, e: unknown): void {
  // Not `asFolderError`: startup-error.ts imports this module.
  const err = e as { code?: unknown; message?: unknown } | null;
  const message = typeof err?.message === 'string' ? err.message : String(e);
  status.textContent =
    err?.code === 'invalid_argument' ? message : `Technische melding: ${message}`;
  status.classList.add('is-error');
}

/**
 * Opens the folder dialog; after a valid choice shows the folder and restarts the app. An
 * empty folder may be a shared folder that has not synced yet, so it is used only after the
 * teacher confirmed starting new data there (review 1.0 M1). A refused folder
 * (`invalid_argument`, Dutch text from the backend) is shown under the button. Exported for
 * the startup error screen's "Andere map kiezen…".
 */
export async function chooseAndRestart(
  api: ChooseApi,
  status: HTMLElement,
  confirmNew: (dir: string) => Promise<boolean> = confirmNewFolder,
): Promise<boolean> {
  let dir: string;
  try {
    const chosen = await api.chooseDataFolder();
    if (chosen === null) return false;
    dir = chosen.dir;
    if (chosen.empty) {
      if (!(await confirmNew(dir))) {
        status.classList.remove('is-error');
        status.textContent = CHOOSE_TEXT.emptyCancelled;
        return false;
      }
      dir = await api.startNewDataFolder();
    }
  } catch (e) {
    showError(status, e);
    return false;
  }
  status.classList.remove('is-error');
  status.textContent = CHOOSE_TEXT.restarting(dir);
  await api.restartApp();
  return true;
}

/** Replaces the startup screen's content with the first-run folder choice. */
export function renderChooseFolder(container: HTMLElement, api: ChooseApi): void {
  const box = el('section', 'startup-error choose-folder');
  box.setAttribute('aria-labelledby', 'choose-folder-title');
  const title = el('h2', 'startup-error-title', CHOOSE_TEXT.title);
  title.id = 'choose-folder-title';
  const status = el('p', 'choose-folder-status');
  status.setAttribute('role', 'status');
  const choose = el('button', 'btn btn--primary', CHOOSE_TEXT.button) as HTMLButtonElement;
  choose.type = 'button';
  choose.addEventListener('click', () => {
    choose.disabled = true;
    void chooseAndRestart(api, status).then((restarting) => {
      if (!restarting) choose.disabled = false;
    });
  });
  box.append(
    title,
    el('p', 'startup-error-advice', CHOOSE_TEXT.intro),
    el('p', 'startup-error-advice', CHOOSE_TEXT.firstUse),
    el('p', 'startup-error-advice', CHOOSE_TEXT.syncing),
    el('p', 'startup-error-detail', CHOOSE_TEXT.local),
    choose,
    status,
  );
  container.replaceChildren(box);
  choose.focus();
}
