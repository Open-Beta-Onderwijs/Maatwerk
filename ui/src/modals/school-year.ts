// SPDX-License-Identifier: AGPL-3.0-or-later

// Schooljaar kiezen: asked before a CSV import (leerlingen, groepen).

import { closeModal, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { CustomSelect } from '../custom-select';

/** Asks for which school year to import; the chosen year, or null when closed otherwise. */
export function askSchoolYear(activeYear: string, existingYears: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const allYears = [...new Set([activeYear, ...existingYears])].sort((a, b) =>
      b.localeCompare(a),
    );
    openModal({
      title: 'Schooljaar kiezen',
      key: 'school-year',
      size: 'sm',
      footerHtml: `
        <button class="btn btn--primary" id="f-year-ok">Verder</button>
        <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>`,
      body: `
      <p class="muted u-mb-12">
        Voor welk schooljaar wil je deze gegevens importeren?
        Als het schooljaar al bestaat, worden de gegevens bijgewerkt.
      </p>
      <div class="form-group">
        <label>Schooljaar</label>
        <div id="f-import-year-host" class="csel-host"></div>
      </div>
      <div class="form-group">
        <label>Of voer een schooljaar in</label>
        <input id="f-import-year-custom" type="text" placeholder="2025-2026" />
      </div>
    `,
      onShow: (el: HTMLElement) => {
        const yearSel = new CustomSelect(el.querySelector<HTMLElement>('#f-import-year-host')!, {
          placeholder: '— kies schooljaar —',
        });
        yearSel.setOptions(allYears.map((y) => ({ value: y, label: y })));
        yearSel.setValue(activeYear);

        el.querySelector('#f-year-ok')!.addEventListener('click', () => {
          const custom = el.querySelector<HTMLInputElement>('#f-import-year-custom')!.value.trim();
          const chosen = custom || yearSel.getValue();
          if (!chosen) {
            toast('Kies een schooljaar.', 'error');
            return;
          }
          resolve(chosen);
          closeModal();
        });
      },
      // Closed any other way (Annuleren, ✕, Escape, backdrop): no year.
      onClose: () => resolve(null),
    });
  });
}
