// SPDX-License-Identifier: AGPL-3.0-or-later

// The one switch of the new choices of 1.6 (M6 decision 66): the taxonomieën besides RTTI, the
// cijferbepalingen besides the N-term, and two marks. Until the end of M6.4 the windows show them
// greyed. A development build opens them with `MAATWERK_BEOORDELING=open` (vite/modes.ts); the e2e
// tests open them in the mock build, which is never bundled into the app or the demo.

export const LATER = 'Komt in een volgende versie';

export const keuzesOpen = (): boolean =>
  __MAATWERK_BEOORDELING__ ||
  (__MAATWERK_MOCK__ && !__MAATWERK_DEMO__ && '__beoordelingOpen' in window);
