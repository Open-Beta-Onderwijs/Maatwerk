// SPDX-License-Identifier: AGPL-3.0-or-later

// Opdracht toevoegen / bewerken (design spec 4.12, board 15): Naam, Beschrijving, Schoolsoort,
// Vakken, Jaarlagen and the observaties it fits as emoji chips; footer "Inhoud bewerken in de
// editor" (left), Annuleren, Opslaan. Only the observaties that fit the chosen schoolsoort, vak
// and jaarlaag are offered (a field without a choice does not filter). Not filtered by toetstype
// (decision 23). Since M5.8 the onderwerpen (opdracht-onderwerpen.ts), above the observaties.
//
// Step 52 (spec section 7, decisions 151-155): a Versie field right of Naam, one letter A-Z.
// Optional for a lone opdracht; required in a group, with the group's other letters (other vakken
// too) as chips; a taken letter is refused on blur and on Opslaan. The group (`versieGroep`)
// is kept from the opdracht as it is.

import { compareNames } from '../domain/ids';
import {
  closeModal,
  formSnapshot,
  guardModalClose,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../shell/modals';
import { changedByName } from '../sync';
import { runSave } from '../components/button';
import { esc } from '../utils/html';
import { openEditor } from './editor';
import { toast } from '../shell/toast';
import type { Observatie, Opdracht } from '../domain/types';
import { onlyVak } from '../domain/vakken';
import { duplicateProblem, groupLetters, groupOf } from '../domain/versies';
import { Store } from '../store';
import { vraagVoor15 } from './eindtermen/pagina';
import { ONDERWERPEN_VELD, wireOnderwerpenVeld } from './opdracht-onderwerpen';
import { metOnderwerpen } from '../domain/onderwerp-keuze';
import { aiStartCard, type AiStartCard } from './opdracht-ai';
import {
  jaarlagenField,
  readChips,
  schoolsoortField,
  vakkenField,
  vakkenProblem,
  wireChips,
  wireVakken,
} from './obs-opd-fields';

interface OpdrachtForm extends Opdracht {
  naam: string;
  beschrijving?: string;
}

interface ObsLike extends Observatie {
  schoolsoort?: string[];
  subjects?: string[];
  jaarlagen?: (string | number)[];
}

/** The observatie fits the chosen values; an empty choice or an empty list always fits. */
function obsFitsSelection(
  obs: ObsLike,
  ss: readonly string[],
  vak: readonly string[],
  jl: readonly string[],
): boolean {
  const fits = (list: readonly string[] | undefined, chosen: readonly string[]) =>
    !chosen.length || !list?.length || list.some((x) => chosen.includes(x));
  return (
    fits(obs.schoolsoort, ss) && fits(obs.subjects, vak) && fits(obs.jaarlagen?.map(String), jl)
  );
}

/** The Versie field's problem with `value` (already upper case), or null. */
export function versieFieldProblem(
  value: string,
  all: Opdracht[],
  self: { id: string; versieGroep?: string | null },
): string | null {
  const group = self.versieGroep ?? null;
  if (!value)
    return group ? 'Vul een versieletter in: deze opdracht hoort bij een groep versies.' : null;
  if (!/^[A-Z]$/.test(value)) return 'Versie is één letter, A tot en met Z.';
  return group ? duplicateProblem(all, { id: self.id, versie: value, versieGroep: group }) : null;
}

/** The Versie field (spec 7): lone "· optioneel" with help; in a group the other letters. */
function versieFieldHtml(value: string, group: string | null, others: string[]): string {
  const hint = group ? '' : ' <span class="form-label-hint">· optioneel</span>';
  const help = group
    ? `<div class="vfield-help"><span>In deze groep:</span>${others.map((l) => `<span class="vfield-chip">${esc(l)}</span>`).join('')}</div>`
    : '<div class="vfield-help">Leeg laten voor een losse opdracht. Vul je een letter in, dan toont de kaart die.</div>';
  return `
    <div class="form-group vfield">
      <label for="f-opver">Versie${hint}</label>
      <input id="f-opver" type="text" maxlength="1" autocomplete="off" spellcheck="false" value="${esc(value)}"${group ? ' required' : ''} aria-describedby="f-opver-help f-opver-err" />
      <div id="f-opver-help">${help}</div>
      <div id="f-opver-err" class="vfield-err" role="alert"></div>
    </div>`;
}

function obsChipsHtml(list: ObsLike[], selected: ReadonlySet<string>): string {
  if (!list.length)
    return '<span class="muted u-fs-13">Geen observaties gevonden voor de huidige selectie.</span>';
  return list
    .map((o) => {
      const on = selected.has(o.id);
      return `<button type="button" class="tog-btn chip-btn opd-obs-chip${on ? ' selected' : ''}" data-obsid="${esc(o.id)}" aria-pressed="${on}" title="${esc(String(o.uitleg ?? o.naam ?? ''))}"><span class="opd-obs-chip-icon" aria-hidden="true">${esc(o.icon ?? '')}</span>${esc(o.naam ?? '')}</button>`;
    })
    .join('');
}

/** Opens the modal; `onSaved` runs after a save (re-render the list). */
export async function openOpdrachtModal(
  existingId: string | null,
  onSaved: () => void,
): Promise<void> {
  // Every observatie, of every vak.
  const allObs = ((await window.maatwerk.readAllJson('observaties')) as ObsLike[])
    .filter((o) => o?.id)
    .sort((a, b) => compareNames(a.naam, b.naam));
  const existing = existingId
    ? ((Store.getOpdrachtenSync() as OpdrachtForm[]).find((o) => o.id === existingId) ?? null)
    : null;
  const isEdit = !!existing;
  const data: OpdrachtForm = existing
    ? structuredClone(existing)
    : {
        id: '',
        naam: '',
        beschrijving: '',
        schoolsoort: [],
        vakken: onlyVak(Store.getActiveSubject(), null),
        jaarlagen: [],
      };
  // Kept across re-renders of the chips; also those hidden by the current filter.
  const selectedObs = new Set(data.observaties ?? []);
  const allOpdrachten = Store.getOpdrachtenSync();
  const versieGroep = existing ? groupOf(existing) : null;
  const otherLetters =
    versieGroep && existing ? groupLetters(allOpdrachten, versieGroep, existing.id) : [];

  openModal({
    title: isEdit ? 'Opdracht bewerken' : 'Opdracht toevoegen',
    key: 'opdracht-edit',
    size: 'form',
    className: 'modal-opd-edit',
    footerHtml: `
      <button class="btn btn--text" data-align="start" id="f-opeditor">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"></path></svg>
        Inhoud bewerken in de editor
      </button>
      <button class="btn btn--primary" id="f-opsave">${isEdit ? 'Opslaan' : 'Toevoegen'}</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <div class="vfield-row">
      <div class="form-group">
        <label for="f-opnam">Naam</label>
        <input id="f-opnam" type="text" value="${esc(data.naam)}" placeholder="bijv. Krachten analyseren" />
      </div>
      ${versieFieldHtml(typeof data.versie === 'string' ? data.versie : '', versieGroep, otherLetters)}
    </div>
    <div class="form-group">
      <label for="f-opbes">Beschrijving</label>
      <textarea id="f-opbes" rows="3" placeholder="Korte omschrijving van de opdracht...">${esc(data.beschrijving ?? '')}</textarea>
    </div>
    ${schoolsoortField('op-ss-group', data.schoolsoort ?? [])}
    ${vakkenField('op-vak-group', data.vakken ?? [])}
    ${jaarlagenField('op-jl-group', data.jaarlagen ?? [])}
    ${ONDERWERPEN_VELD}
    <div class="form-group">
      <span class="form-label" id="op-obs-label">Observaties <span class="form-label-hint">· deze opdracht past bij</span></span>
      <div id="op-obs-group" class="opd-obs-group" role="group" aria-labelledby="op-obs-label"></div>
    </div>
    <div id="op-ai-slot"></div>
    `,
    onShow: (el, d) => {
      // Someone else changed or removed this opdracht: the save would be refused, so it loads again
      // with their version (as Toets bewerken). Another sectie can link its onderwerpen here too.
      if (existing)
        onModalSync('opdracht', async (ev) => {
          if (ev.id !== existing.id) return;
          const who = await changedByName(ev);
          if (!ev.after)
            showReloadNotice('Deze opdracht is verwijderd door een collega.', () => {
              closeModal();
              onSaved();
            });
          else
            showReloadNotice(
              `Deze opdracht is gewijzigd door ${who}. Het venster wordt opnieuw geladen.`,
              () => openOpdrachtModal(existing.id, onSaved),
            );
        });
      const group = el.querySelector<HTMLElement>('#op-obs-group')!;
      const chosen = () => ({
        ss: readChips(el, 'op-ss-group', 'ss'),
        vak: readChips(el, 'op-vak-group', 'vak'),
        jl: readChips(el, 'op-jl-group', 'jl'),
      });
      const renderObs = () => {
        const { ss, vak, jl } = chosen();
        group.innerHTML = obsChipsHtml(
          allObs.filter((o) => obsFitsSelection(o, ss, vak, jl)),
          selectedObs,
        );
      };
      renderObs();
      const onderwerpen = wireOnderwerpenVeld(d, existing, chosen);
      const onKeuze = () => {
        renderObs();
        onderwerpen.ververs();
      };
      wireVakken(el, 'op-vak-group', { onChange: onKeuze });
      wireChips(el, ['op-ss-group', 'op-jl-group'], onKeuze);
      group.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('.opd-obs-chip');
        if (!b) return;
        const id = b.dataset.obsid!;
        if (selectedObs.has(id)) selectedObs.delete(id);
        else selectedObs.add(id);
        b.classList.toggle('selected', selectedObs.has(id));
        b.setAttribute('aria-pressed', String(selectedObs.has(id)));
      });

      // The Versie field: upper case while typing, checked on blur and on Opslaan.
      const versieInput = el.querySelector<HTMLInputElement>('#f-opver')!;
      const versieErr = el.querySelector<HTMLElement>('#f-opver-err')!;
      const checkVersie = (): string | null => {
        const problem = versieFieldProblem(versieInput.value.trim(), allOpdrachten, {
          id: existing?.id ?? '',
          versieGroep,
        });
        if (problem) versieInput.setAttribute('aria-invalid', 'true');
        else versieInput.removeAttribute('aria-invalid');
        versieErr.textContent = problem ?? '';
        return problem;
      };
      versieInput.addEventListener('input', () => {
        versieInput.value = versieInput.value.toUpperCase();
        if (versieInput.hasAttribute('aria-invalid')) checkVersie();
      });
      versieInput.addEventListener('blur', () => void checkVersie());

      // Once per dialog: a repeated save (after a refusal) writes the same opdracht and folder,
      // never a second one (review 1.0 M9).
      const newId = Store.newOpdrachtId();
      /** Validates and saves; the saved opdracht, or null when a field is missing. */
      const save = async (): Promise<OpdrachtForm | null> => {
        const naam = el.querySelector<HTMLInputElement>('#f-opnam')!.value.trim();
        const { ss: schoolsoort, vak: vakken, jl } = chosen();
        if (!naam) return (toast('Vul een naam in.', 'error'), null);
        if (checkVersie()) {
          versieInput.focus();
          return null;
        }
        const versie = versieInput.value.trim();
        if (!schoolsoort.length)
          return (toast('Selecteer minstens één schoolsoort.', 'error'), null);
        const problem = vakkenProblem(vakken);
        if (problem) return (toast(problem, 'error'), null);
        if (!jl.length) return (toast('Selecteer minstens één jaarlaag.', 'error'), null);
        // Saved: the ones chosen and still offered for the chosen schoolsoort, vak and jaarlaag.
        const offered = new Set(
          allObs.filter((o) => obsFitsSelection(o, schoolsoort, vakken, jl)).map((o) => o.id),
        );
        const id = existing?.id ?? newId;
        const velden: OpdrachtForm = {
          id,
          naam,
          beschrijving: el.querySelector<HTMLTextAreaElement>('#f-opbes')!.value.trim(),
          schoolsoort,
          vakken,
          jaarlagen: jl.map(Number),
          observaties: [...selectedObs].filter((o) => offered.has(o)),
          // Step 52: the letter from the field, the group as it is (decision 151-156).
          ...(versie ? { versie } : {}),
          ...(versieGroep ? { versieGroep } : {}),
          // The version that this window shows: a newer file is a conflict, also when the cache has it.
          ...(existing ? { _meta: existing._meta ?? ({ rev: 0 } as Opdracht['_meta']) } : {}),
        };
        const saved = metOnderwerpen(velden, onderwerpen.ids());
        // The first save that 1.3 cannot read makes it read-only for the school (M5 decision 107).
        if (saved.onderwerpen && !(await vraagVoor15('Deze opdracht heeft onderwerpen.')))
          return null;
        // The window went meanwhile: a colleague changed or removed the opdracht.
        if (!d.isOpen) return null;
        // C14: a new opdracht gets its folder, after its record claimed the id (review 1.0 m10).
        if (existing) await Store.upsertOpdracht(saved);
        else await Store.createOpdracht(saved);
        return saved;
      };

      // Decision 74 (board 63): a new opdracht can start with the AI.
      const saveBtn = el.querySelector<HTMLButtonElement>('#f-opsave')!;
      let aiCard: AiStartCard | null = null;
      const user = Store.getActiveUser() as { id?: string } | null;
      if (!isEdit && user?.id) {
        void aiStartCard(window.maatwerk.ai, user.id, (on) => {
          saveBtn.textContent = on ? 'Opslaan en AI starten' : 'Toevoegen';
        }).then((card) => {
          if (!card || !el.isConnected) return;
          aiCard = card;
          el.querySelector('#op-ai-slot')!.replaceWith(card.element);
        });
      }

      const editorBtn = el.querySelector<HTMLButtonElement>('#f-opeditor')!;
      // Both buttons save: one save at a time (review 1.0 M9).
      const saving = () => [saveBtn, editorBtn].some((b) => b.getAttribute('aria-busy') === 'true');
      saveBtn.addEventListener('click', () => {
        if (saving()) return;
        const ai = aiCard?.value() ?? null;
        if (ai && !ai.message) {
          toast('Beschrijf wat er in de opdracht moet staan.', 'error');
          el.querySelector<HTMLElement>('#op-ai-text')?.focus();
          return;
        }
        void runSave(saveBtn, async () => {
          const saved = await save();
          if (!saved) return;
          d.close();
          onSaved();
          if (ai) {
            // The opdracht holds the empty template until a proposal is applied.
            openEditor(saved, { provider: ai.provider, message: ai.message, send: true });
            return;
          }
          toast(`Opdracht ${isEdit ? 'bijgewerkt' : 'toegevoegd'}.`, 'success');
        });
      });
      // Saves first (a new opdracht needs its folder, a change must not be lost), then opens the
      // editor. An unchanged opdracht is not written again (review 30-31 m2).
      editorBtn.addEventListener('click', () => {
        if (saving()) return;
        if (existing && snapshot() === initial) {
          d.close();
          void openEditor(existing);
          return;
        }
        void runSave(editorBtn, async () => {
          const saved = await save();
          if (!saved) return;
          d.close();
          onSaved();
          void openEditor(saved);
        });
      });

      const snapshot = () =>
        `${formSnapshot(el, '#op-ow-group')}${[...selectedObs].sort().join()}|${onderwerpen.ids().sort().join()}`;
      const initial = snapshot();
      guardModalClose(() => snapshot() !== initial);
    },
  });
}
