// SPDX-License-Identifier: AGPL-3.0-or-later

import { readPhoto } from '../components/avatar';
import { Store } from '../store';

/** The default watermark file (an SVG; 0.47 cleared a PNG named in school.json, D29). */
const DEFAULT_WATERMERK = 'afbeeldingen/school-watermerk.svg';

/** The school's watermark at the bottom right of the app (split from app.js in step 44b). */
export async function applyWatermerk(): Promise<void> {
  const watermerk = Store.getSchoolSync()?.watermerk;
  const rel = typeof watermerk === 'string' && watermerk ? watermerk : DEFAULT_WATERMERK;
  const dataUrl = await readPhoto(rel);
  // A removed watermark goes from the screen too (review 26-28 n5).
  if (dataUrl) document.documentElement.style.setProperty('--watermerk-url', `url("${dataUrl}")`);
  else document.documentElement.style.removeProperty('--watermerk-url');
}
