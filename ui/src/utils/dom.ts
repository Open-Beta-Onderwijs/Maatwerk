// SPDX-License-Identifier: AGPL-3.0-or-later

// Small DOM helpers for screens built with createElement (review 9 n9).

/** A new `<tag>` with an optional class and text. */
export function el(tag: string, className = '', content = ''): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content) node.textContent = content;
  return node;
}
