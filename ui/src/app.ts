// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The main window's start-up (app.js until step 44b). main.ts imports it once the bridge
 * exists. It wires the shell (navigation, filter bar, year selects, user
 * badge, notices, background refresh), registers the screens and opens the first screen. It
 * exports nothing: screens and modals import the shell modules they use directly.
 */

import { renderChooseFolder } from './screens/choose-folder';
import { renderGebruikers } from './screens/gebruikers';
import { renderGroepen, renderGroepenForYear } from './screens/groepen';
import { leerlingenState, renderLeerlingen, renderStudentList } from './screens/leerlingen';
import { renderStartup } from './screens/login/login';
import { renderObservaties } from './screens/observaties';
import { renderOpdrachten } from './screens/opdrachten';
import { watchMigration } from './screens/migration';
import { renderInstellingen } from './screens/instellingen';
import { renderRubrics } from './screens/rubrics';
import { asFolderError, renderStartupError } from './screens/startup-error';
import { renderToetsen, renderToetsenList, setListRenderHook } from './screens/toetsen';
import { noteReadOnly } from './services/read-only';
import { wireFilterBar } from './shell/filter-bar';
import { markRendered, navigateTo, registerScreens, wireNavButtons } from './shell/nav';
import { installNotices } from './shell/notices';
import { installScreenRefresh } from './shell/screen-refresh';
import { hideSplash, setSplashStatus } from './shell/splash';
import { toast } from './shell/toast';
import { watchTopbar } from './shell/topbar-fit';
import { wireUserBadge } from './shell/user-badge';
import { applyWatermerk } from './shell/watermerk';
import { groupsYear, initYearSelects, onYearChosen, yearSelects } from './shell/year-selects';
import { Store } from './store';
import * as Sync from './sync';

function screenHost(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
}

registerScreens({
  startup: renderStartup,
  leerlingen: renderLeerlingen,
  groepen: renderGroepen,
  toetsen: renderToetsen,
  rubrics: renderRubrics,
  observaties: renderObservaties,
  opdrachten: renderOpdrachten,
  gebruikers: renderGebruikers,
  instellingen: () =>
    renderInstellingen(screenHost('screen-instellingen'), {
      api: window.maatwerk,
      store: Store,
      toast,
      onRestored: async (path: string) => {
        // Own writes are not echoed by the watcher (review 7b M2): refreshed as a colleague's
        // change would be, so year data (groups, exams, scores) is current at once (7b).
        await Sync.refresh(path);
        Store.forgetFile(path);
        toast('Hersteld uit de snapshot.', 'success');
      },
    }),
});

// Every Toetsen list render counts as rendered for the current view, also a redraw after the
// score modal closes (review 7c n2: the next visit rendered once more for nothing).
setListRenderHook(() => markRendered('toetsen'));

// The Leerlingen screen keeps the shared year in its own state.
onYearChosen((year) => {
  leerlingenState.year = year;
});

installScreenRefresh({
  leerlingen: {
    types: ['students', 'group'],
    year: () => leerlingenState.year,
    render: () => renderStudentList({ staged: false }),
  },
  groepen: {
    types: ['group', 'students', 'exam', 'scores'],
    year: () => yearSelects().groupsYear.getValue(),
    render: () => renderGroepenForYear(groupsYear()),
  },
  toetsen: {
    types: ['exam', 'scores', 'group'],
    year: () => yearSelects().toetsenYear.getValue(),
    render: () => renderToetsenList(),
  },
  // An exam change can change a rubric's use (step 22 writes `rubric_id`).
  rubrics: { types: ['rubric', 'observatie', 'exam'], render: () => renderRubrics() },
  observaties: {
    types: ['observatie', 'group', 'rubric', 'exam', 'opdracht'],
    year: () => Store.getConfigSync().activeYear,
    render: () => renderObservaties(),
  },
  opdrachten: {
    types: ['opdracht', 'observatie'],
    paths: /^(eindtermen|leerlijn)\//,
    render: () => renderOpdrachten(),
  },
  gebruikers: { types: ['gebruikers'], render: () => renderGebruikers() },
});

// On a narrow window the wordmark makes way for the tabs (user 2026-11-10).
watchTopbar();
wireNavButtons();
wireFilterBar();
wireUserBadge();
installNotices();
Sync.start();

// The splash (F-06) stays until the first screen is there, whatever it is.
let loginShown = false;

async function init(): Promise<void> {
  // An unusable data folder gets its own screen instead of an empty app (review 4b m5).
  const container = screenHost('screen-startup');
  let status;
  try {
    setSplashStatus('Gedeelde map openen…');
    // A folder of 1.2 is migrated while the backend opens it.
    const migration = watchMigration(container, window.maatwerk);
    status = await window.maatwerk.dataFolderStatus();
    if (!(await migration.finish())) return;
    setSplashStatus('Gegevens laden…');
    if (!status.error) await Store.preload();
  } catch (e) {
    status = { dataDir: status?.dataDir ?? '', source: status?.source, error: asFolderError(e) };
  }
  if (status.error?.code === 'no_data_folder') {
    // First run on this PC (step 16a): choose the shared data folder.
    renderChooseFolder(container, window.maatwerk);
    return;
  }
  if (status.error) {
    console.error('[startup]', status.error.code, status.error.message);
    renderStartupError(container, status.dataDir, status.error, window.maatwerk, status.source);
    return;
  }
  // An older app on data that needs a newer one: read-only, with a banner.
  if (status.readOnly) noteReadOnly();
  void applyWatermerk();
  initYearSelects({
    studentYear: () => renderStudentList(),
    groupsYear: (year) => renderGroepenForYear(year),
    toetsenYear: (year) => {
      void Store.preloadScores(year).catch(() => {}); // before the statistics (step 7c)
      renderToetsenList();
    },
  });
  setSplashStatus('Bijna klaar…');
  // The login screen removes the splash once its vak tiles are there.
  loginShown = true;
  navigateTo('startup');
}

void init().finally(() => {
  if (!loginShown) hideSplash();
});
