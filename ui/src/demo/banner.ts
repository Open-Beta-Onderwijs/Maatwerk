// SPDX-License-Identifier: AGPL-3.0-or-later

// The demo banner (decision 25): the data is made up, nothing is saved, and where to get the
// real program. A bar at the bottom of the window, over every screen, so no layout moves.

import { esc } from '../utils/html';
import './demo.css';

export const DOWNLOAD_URL = 'https://github.com/Open-Beta-Onderwijs/Maatwerk/releases/latest';

export const BANNER_TEXT = 'Demo met fictieve gegevens; niets wordt opgeslagen.';

export function mountDemoBanner(doc: Document = document): HTMLElement {
  const bar = doc.createElement('aside');
  bar.className = 'demo-banner';
  bar.setAttribute('aria-label', 'Demo');
  bar.innerHTML =
    `<span class="demo-banner-text">${esc(BANNER_TEXT)}</span>` +
    `<a class="demo-banner-link" href="${esc(DOWNLOAD_URL)}" target="_blank" rel="noopener">Download Maatwerk</a>`;
  doc.body.append(bar);
  return bar;
}
