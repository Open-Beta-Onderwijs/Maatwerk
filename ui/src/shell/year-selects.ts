// SPDX-License-Identifier: AGPL-3.0-or-later

// The school year selects of Leerlingen, Groepen and Toetsen (split from app.js in step 44b).
// F-21: the year chosen on any screen is the teacher's active year, on every screen and (saved
// in their user file) on every PC. The screens' redraws are passed in by app.ts, so this module
// imports no screen.

import { CustomSelect } from '../custom-select';
import { Store } from '../store';

export interface YearSelects {
  studentYear: CustomSelect;
  groupsYear: CustomSelect;
  toetsenYear: CustomSelect;
}

/** What a screen does after its year changed (the year is loaded and watched by then). */
export type YearRedraws = Record<keyof YearSelects, (year: string) => unknown>;

const HOSTS: Record<keyof YearSelects, string> = {
  studentYear: 'student-year-select',
  groupsYear: 'groups-year-select',
  toetsenYear: 'toetsen-year-select',
};

let selects: YearSelects | null = null;
let yearListener: (year: string | null) => void = () => {};

/** The selects; created at start, before any screen renders. */
export function yearSelects(): YearSelects {
  if (!selects) throw new Error('year selects used before initYearSelects()');
  return selects;
}

/** The year the Groepen screen shows, else the active year. */
export function groupsYear(): string {
  return yearSelects().groupsYear.getValue() || Store.getConfigSync().activeYear;
}

/** Told about every change of the shared year (the Leerlingen screen keeps its own copy). */
export function onYearChosen(listener: (year: string | null) => void): void {
  yearListener = listener;
}

function chooseYear(year: string): void {
  for (const sel of Object.values(yearSelects())) {
    if (sel.getValue() !== year) sel.setValue(year);
  }
  yearListener(year);
  if (Store.getActiveUser() && Store.getConfigSync().activeYear !== year) {
    void Store.savePreferences({ activeYear: year });
  }
}

/** After logout: the next teacher starts in their own active year. */
export function forgetYear(): void {
  if (!selects) return;
  for (const sel of Object.values(selects)) sel.setValue(null);
  yearListener(null);
}

export function initYearSelects(redraws: YearRedraws): void {
  const make = (key: keyof YearSelects): CustomSelect => {
    const host = document.getElementById(HOSTS[key]);
    if (!host) throw new Error(`#${HOSTS[key]} missing`);
    return new CustomSelect(host, {
      placeholder: '— kies schooljaar —',
      onChange: async (year) => {
        chooseYear(year);
        void window.maatwerk.setWatchYear(year);
        await Store.loadYear(year);
        void redraws[key](year);
      },
    });
  };
  selects = {
    studentYear: make('studentYear'),
    groupsYear: make('groupsYear'),
    toetsenYear: make('toetsenYear'),
  };
}
