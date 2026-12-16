// SPDX-License-Identifier: AGPL-3.0-or-later

// "Leerling toevoegen" / "Leerling bewerken" and deleting a student (TS in step 44b). The CSV
// import is in leerling-import.ts.

import { CustomSelect } from '../custom-select';
import { runSave } from '../components/button';
import { confirmDialog } from '../components/dialog';
import { normalStamklas } from '../domain/csv-import';
import { fullName } from '../domain/ids';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import type { Student } from '../domain/types';
import { normalStudentId } from '../domain/v2';
import {
  JAARLAGEN,
  leerlingenState,
  renderLeerlingen,
  renderStudentList,
} from '../screens/leerlingen';
import {
  closeModal,
  formSnapshot,
  guardModalClose,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../shell/modals';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { studentChange } from '../sync';

const GESLACHT_OPTIONS = [
  { value: '', label: '—' },
  { value: 'M', label: 'M' },
  { value: 'V', label: 'V' },
  { value: 'X', label: 'X' },
];

function bodyHtml(id: string | null): string {
  const jaarlaagHtml = JAARLAGEN.map(
    (jl) =>
      `<button type="button" class="tog-btn tog-btn--square jl-btn jl-s-toggle" data-jl="${jl}">${jl}</button>`,
  ).join('');
  // Only the school's own schoolsoorten can be chosen (all when it has set none).
  const schoolSS = Store.getSchoolSync().schoolsoort ?? [];
  const schoolsoortHtml = SCHOOLSOORTEN.map((ss) => {
    const disabled = schoolSS.length > 0 && !schoolSS.includes(ss);
    return `<button type="button" class="tog-btn tog-btn--control ss-s-toggle${disabled ? ' tog-btn-disabled' : ''}" data-ss="${ss}"${disabled ? ' disabled' : ''}>${ss}</button>`;
  }).join('');
  return `
    <div class="form-row">
      <div class="u-flex-1 form-group">
        <label>Leerlingnummer</label>
        <input id="f-sid" type="number" placeholder="105455" ${id ? 'disabled' : ''} />
      </div>
      <div class="u-flex-1 form-group">
        <label>Geslacht</label>
        <div id="f-sgeslacht-host" class="csel-host"></div>
      </div>
    </div>
    <div class="form-row">
      <div class="u-flex-2 form-group">
        <label>Voornaam</label>
        <input id="f-svoornaam" type="text" />
      </div>
      <div class="u-flex-1 form-group">
        <label>Tussenvoegsel</label>
        <input id="f-stussen" type="text" placeholder="van" />
      </div>
      <div class="u-flex-2 form-group">
        <label>Achternaam</label>
        <input id="f-sachter" type="text" />
      </div>
    </div>
    <div class="u-gap-20 form-row">
      <div class="u-flex-auto u-mb-0 form-group">
        <label>Jaarlaag</label>
        <div class="btn-toggle-group">${jaarlaagHtml}</div>
      </div>
      <div class="u-flex-2 u-mb-0 form-group">
        <label>Stamklas</label>
        <input id="f-sstamklas" type="text" placeholder="5A" />
      </div>
    </div>
    <div class="u-mt-10 form-row">
      <div class="u-flex-1 u-mb-0 form-group">
        <label>Schoolsoort</label>
        <div class="vak-toggle-group vak-toggle-group--nowrap">${schoolsoortHtml}</div>
      </div>
      <div class="u-flex-auto u-mb-0 form-group">
        <label>Schooljaar</label>
        <div id="f-syear-label" class="u-py-7 u-fs-13 u-text-muted u-italic"></div>
      </div>
    </div>`;
}

/** The form's inputs, looked up once. */
function fields(el: HTMLElement) {
  const input = (sel: string) => {
    const found = el.querySelector<HTMLInputElement>(sel);
    if (!found) throw new Error(`${sel} missing`);
    return found;
  };
  return {
    id: input('#f-sid'),
    voornaam: input('#f-svoornaam'),
    tussenvoegsel: input('#f-stussen'),
    achternaam: input('#f-sachter'),
    stamklas: input('#f-sstamklas'),
  };
}

/** A colleague changed or removed the student while it is being edited. */
function watchStudent(id: string, year: string): void {
  onModalSync('students', (ev) => {
    if (ev.year !== year) return;
    const change = studentChange(ev, id);
    if (change === 'same') return;
    if (change === 'removed') {
      showReloadNotice('Deze leerling is verwijderd door een collega.', () => {
        closeModal();
        renderStudentList();
      });
    } else {
      showReloadNotice(
        'De gegevens van deze leerling zijn gewijzigd door een collega. Het venster wordt opnieuw geladen.',
        () => openStudentModal(id),
      );
    }
  });
}

export function openStudentModal(id: string | null): void {
  openModal({
    title: id ? 'Leerling bewerken' : 'Leerling toevoegen',
    key: 'student-edit',
    size: 'form',
    footerHtml: `
      <button class="btn btn--primary" id="f-s-save">Opslaan</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: bodyHtml(id),
    onShow: async (el, d) => {
      const year = leerlingenState.year || Store.getConfigSync().activeYear;
      const yearLabel = el.querySelector('#f-syear-label');
      if (yearLabel) yearLabel.textContent = year;
      if (id) watchStudent(id, year);

      const f = fields(el);
      const geslachtHost = el.querySelector<HTMLElement>('#f-sgeslacht-host');
      if (!geslachtHost) return;
      const geslacht = new CustomSelect(geslachtHost, { placeholder: '—' });
      geslacht.setOptions(GESLACHT_OPTIONS);
      geslacht.setValue('');

      const jlButtons = [...el.querySelectorAll<HTMLElement>('.jl-s-toggle')];
      const ssButtons = [...el.querySelectorAll<HTMLElement>('.ss-s-toggle')];

      if (id) {
        const s = (await Store.getStudents(year)).find((x) => x.id === id);
        if (s) {
          f.id.value = s.id;
          f.voornaam.value = s.voornaam ?? '';
          f.tussenvoegsel.value = s.tussenvoegsel ?? '';
          f.achternaam.value = s.achternaam ?? s.name ?? '';
          f.stamklas.value = s.stamklas ?? '';
          geslacht.setValue(typeof s.geslacht === 'string' ? s.geslacht : '');
          for (const b of jlButtons) b.classList.toggle('selected', b.dataset.jl === s.jaarlaag);
          for (const b of ssButtons) {
            b.classList.toggle('selected', (s.schoolsoort ?? []).includes(b.dataset.ss ?? ''));
          }
        }
      }

      // Jaarlaag: one; schoolsoort: any.
      for (const btn of jlButtons) {
        btn.addEventListener('click', () => {
          for (const b of jlButtons) b.classList.toggle('selected', b === btn);
        });
      }
      for (const btn of ssButtons) {
        btn.addEventListener('click', () => btn.classList.toggle('selected'));
      }
      // ✕, Escape, the backdrop, the window close and a logout ask first (review 1.0 M8, 09 m3).
      const initial = formSnapshot(el);
      guardModalClose(() => formSnapshot(el) !== initial, null, d);

      // Busy from the click: the duplicate check awaits, and a double click must not pass twice
      // (review 44 n6, 1.0 M9).
      const saveBtn = el.querySelector<HTMLButtonElement>('#f-s-save');
      saveBtn?.addEventListener(
        'click',
        () =>
          void runSave(saveBtn, async () => {
            // C8: a string; which numbers are accepted is unchanged.
            const sid = normalStudentId(f.id.value);
            const achternaam = f.achternaam.value.trim();
            if (!sid || !achternaam) {
              toast('Vul leerlingnummer en achternaam in.', 'error');
              return;
            }
            // A new student never replaces an existing one (user 2026-12-01; was a silent overwrite).
            if (!id) {
              const existing = (await Store.getStudents(year)).find((x) => x.id === sid);
              if (existing) {
                toast(`Leerlingnummer ${sid} bestaat al (${fullName(existing)}).`, 'error');
                return;
              }
            }
            const student: Student = {
              id: sid,
              voornaam: f.voornaam.value.trim(),
              tussenvoegsel: f.tussenvoegsel.value.trim(),
              achternaam,
              stamklas: normalStamklas(f.stamklas.value), // decision 108: "3a" is "3A"
              geslacht: geslacht.getValue() ?? '',
              jaarlaag: jlButtons.find((b) => b.classList.contains('selected'))?.dataset.jl ?? '',
              schoolsoort: ssButtons
                .filter((b) => b.classList.contains('selected'))
                .map((b) => b.dataset.ss ?? ''),
            };
            await Store.upsertStudent(student, year);
            d.close();
            toast('Leerling opgeslagen.', 'success');
            renderLeerlingen();
          }),
      );
    },
  });
}

export async function deleteStudent(id: string): Promise<void> {
  if (!(await confirmDialog('Leerling verwijderen?', { okLabel: 'Verwijderen', danger: true }))) {
    return;
  }
  const year = leerlingenState.year || Store.getConfigSync().activeYear;
  await Store.deleteStudent(id, year);
  toast('Leerling verwijderd.', 'info');
  renderStudentList();
}
