// SPDX-License-Identifier: AGPL-3.0-or-later

// The tooltips on the options of Taxonomie and Cijferbepaling (M6 decision 58, board 155), on hover
// and on keyboard focus: the levels of a taxonomie, or three settings of a cijferbepaling with their
// graph. A greyed option has none: its own title says why it is off.

import { METHODEN, type Methode } from '../domain/norm-keuze';
import { normVoorbeeld, VOORBEELD_KOLOMMEN, VOORBEELD_PUNTEN } from '../domain/norm-voorbeeld';
import { TAXONOMIEEN, type TaxonomieKeuze } from '../domain/taxonomie';
import { placeTip } from '../overview/tooltip';
import { esc } from '../utils/html';

const x = (punten: number) => 26 + (300 * punten) / VOORBEELD_PUNTEN;
const y = (cijfer: number) => 134 - (cijfer - 1) * 13.6;

function taxonomieTip(t: TaxonomieKeuze): string {
  const { naam, inleiding, niveaus, voet } = TAXONOMIEEN[t];
  const lijst = niveaus
    .map((n) => `<dt>${n.letter}</dt><dd><b>${n.naam}:</b> ${esc(n.uitleg)}</dd>`)
    .join('');
  return `<b class="keuze-tip__kop">${naam}</b><span>${esc(inleiding)}</span>
    ${lijst ? `<dl>${lijst}</dl>` : ''}${voet ? `<span class="muted">${esc(voet)}</span>` : ''}`;
}

function methodeTip(m: Methode): string {
  const { uitleg, regels } = normVoorbeeld(m);
  const raster = [1, 4, 7, 10]
    .map(
      (g) =>
        `<line class="keuze-tip__raster" x1="26" x2="326" y1="${y(g)}" y2="${y(g)}"/><text x="19" y="${y(g) + 4}" text-anchor="end">${g}</text>`,
    )
    .join('');
  const as = [0, 5, 10, 15, 20]
    .map((p) => `<text x="${x(p)}" y="152" text-anchor="middle">${p}</text>`)
    .join('');
  const lijnen = regels
    .map(
      ({ lijn }, i) =>
        `<polyline class="keuze-tip__lijn keuze-tip__lijn--${i + 1}" points="${lijn.map(([p, g]) => `${x(p).toFixed(1)},${y(g).toFixed(1)}`).join(' ')}"/>`,
    )
    .join('');
  const rijen = regels
    .map(
      ({ naam, cijfers }, i) =>
        `<tr><th scope="row"><svg width="24" height="8" aria-hidden="true"><line class="keuze-tip__lijn keuze-tip__lijn--${i + 1}" x1="0" x2="24" y1="4" y2="4"/></svg>${esc(naam)}</th>${cijfers.map((c) => `<td>${c}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<b class="keuze-tip__kop">${METHODEN[m]}</b><span>${esc(uitleg)}</span>
    <svg viewBox="0 0 356 172" aria-hidden="true">
      ${raster}<line class="keuze-tip__grens" x1="26" x2="326" y1="${y(5.5)}" y2="${y(5.5)}"/><text x="331" y="${y(5.5) + 4}">5,5</text>
      ${as}<text x="176" y="168" text-anchor="middle">punten</text>${lijnen}
    </svg>
    <table><thead><tr><th scope="col">Toets van ${VOORBEELD_PUNTEN} punten</th>${VOORBEELD_KOLOMMEN.map((k) => `<th scope="col">${k}</th>`).join('')}</tr></thead><tbody>${rijen}</tbody></table>`;
}

/** The option under the pointer or the focus, with its tooltip; null for anything else. */
function inhoud(el: Element | null): { knop: HTMLElement; html: () => string } | null {
  const knop = el?.closest<HTMLButtonElement>('.tax-btn, .methode-btn');
  if (!knop || knop.disabled) return null;
  const v = knop.dataset.v!;
  return {
    knop,
    html: () =>
      knop.classList.contains('tax-btn')
        ? taxonomieTip(v as TaxonomieKeuze)
        : methodeTip(v as Methode),
  };
}

/** The tooltip goes with the dialog that `root` is in. */
export function installKeuzeTips(root: HTMLElement): void {
  const tip = document.createElement('div');
  tip.className = 'keuze-tip';
  tip.id = 'keuze-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  const laag = root.closest<HTMLElement>('.dlg-backdrop') ?? root;
  laag.append(tip);
  let bij: HTMLElement | null = null;

  const weg = () => {
    tip.hidden = true;
    bij?.removeAttribute('aria-describedby');
    bij = null;
  };
  const toon = (el: Element | null) => {
    const wat = inhoud(el);
    if (wat && wat.knop === bij) return;
    weg();
    if (!wat) return;
    bij = wat.knop;
    bij.setAttribute('aria-describedby', tip.id);
    tip.innerHTML = wat.html();
    tip.hidden = false;
    const { left, top } = placeTip(
      bij.getBoundingClientRect(),
      tip.offsetWidth,
      tip.offsetHeight,
      window.innerWidth,
      window.innerHeight,
      false,
    );
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  };

  laag.addEventListener('mouseover', (e) => toon(e.target as Element));
  laag.addEventListener('mouseleave', weg);
  // Only the keyboard: after a click the pointer already shows it.
  root.addEventListener('focusin', (e) => {
    const el = e.target as Element;
    if (el.matches(':focus-visible')) toon(el);
  });
  root.addEventListener('focusout', weg);
  root.addEventListener('scroll', weg, true);
}
