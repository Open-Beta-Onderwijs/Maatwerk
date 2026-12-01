// SPDX-License-Identifier: AGPL-3.0-or-later

// Toggle buttons carry their state in the `selected` class (Schoolsoort, Jaarlaag, Periode,
// Subcategorie, a question's Opgave, Max punten and RTTI). Review 20 m5: assistive technology
// needs `aria-pressed` too. Instead of touching every place that toggles the class, the state is
// mirrored: now, and on every later change or added button.

const TOGGLES = '.tog-btn, .sec-btn';
const GROUPS = '.btn-toggle-group, .exam-chips, .sec-btn-group';

function sync(btn: Element): void {
  const v = String(btn.classList.contains('selected'));
  if (btn.getAttribute('aria-pressed') !== v) btn.setAttribute('aria-pressed', v);
}

/** A group of toggles gets role="group", named by the form label just before it. */
function label(group: Element): void {
  if (group.hasAttribute('role')) return;
  const text = group.previousElementSibling?.matches('label')
    ? group.previousElementSibling.textContent?.trim()
    : '';
  group.setAttribute('role', 'group');
  if (text) group.setAttribute('aria-label', text);
}

function scan(root: ParentNode): void {
  if (root instanceof Element && root.matches(TOGGLES)) sync(root);
  if (root instanceof Element && root.matches(GROUPS)) label(root);
  root.querySelectorAll(TOGGLES).forEach(sync);
  root.querySelectorAll(GROUPS).forEach(label);
}

/** Keeps `aria-pressed` of the toggle buttons in `root` equal to their `selected` class. */
export function mirrorPressed(root: HTMLElement): () => void {
  scan(root);
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') {
        if ((r.target as Element).matches(TOGGLES)) sync(r.target as Element);
      } else {
        r.addedNodes.forEach((n) => {
          if (n instanceof Element) scan(n);
        });
      }
    }
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  return () => observer.disconnect();
}
