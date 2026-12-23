// SPDX-License-Identifier: AGPL-3.0-or-later

// "Sectie toevoegen" and "Naam en emoji" (Instellingen › Secties, board 112 A). A new sectie gets
// its key from the name once (M3 decision 35); the key stays when the name changes. Saves at once.

import { reportSave } from '../components/button';
import { openDialog, type Dialog } from '../components/dialog';
import { freeKey, slug } from '../domain/vak-catalogue';
import { formRow } from '../screens/instellingen/card';
import { toast } from '../shell/toast';
import type { School } from '../store';
import { h } from '../utils/dom';
import { saveSchool } from './toetsnummers';

const EMOJI = [
  ...['📐', '🧮', '⚡', '🌱', '⚗️', '🔬', '🧪', '💻', '🌍', '📜', '🏛️', '💶', '📈', '⚖️'],
  ...['📚', '✍️', '💬', '🗣️', '🎨', '🎵', '🎭', '🏃', '🧠', '🍎', '🩺', '🔧', '🌿', '🕊️'],
];

/** The school with a new sectie; its key is a free slug of the name. */
export function addSectie(school: School, naam: string, emoji: string): School {
  const key = freeKey(slug(naam), (k) => k in (school.secties ?? {}));
  const sectie = {
    naam,
    ...(emoji ? { emoji } : {}),
    vakken: [],
    combinaties: { schoolsoorten: [], vakken: [] },
    combinatiesBevestigd: true,
  };
  return { ...school, secties: { ...school.secties, [key]: sectie } };
}

export function openSectieModal(o: {
  /** The sectie to change; absent: a new one. */
  sectie?: string;
  school: School;
  onSaved: () => unknown;
}): void {
  const old = o.sectie === undefined ? undefined : o.school.secties?.[o.sectie];
  const naam = h('input', { type: 'text', id: 'sectie-naam', value: old?.naam ?? '' });
  const emoji = h('input', {
    type: 'text',
    id: 'sectie-emoji',
    maxlength: 12,
    value: old?.emoji ?? '',
    placeholder: 'geen',
    autocomplete: 'off',
  });
  const grid = h(
    'div',
    { class: 'sectie-emoji-grid', role: 'group', 'aria-label': 'Emoji kiezen' },
    ...EMOJI.map((e) =>
      h(
        'button',
        {
          type: 'button',
          'aria-label': `Emoji ${e}`,
          onclick: () => {
            emoji.value = e;
          },
        },
        e,
      ),
    ),
  );
  const problem = h('p', { class: 'pin-error', role: 'alert', hidden: true });
  const save = async (d: Dialog) => {
    const name = naam.value.trim();
    const same = Object.entries(o.school.secties ?? {}).some(
      ([k, s]) => k !== o.sectie && s?.naam?.toLowerCase() === name.toLowerCase(),
    );
    const wrong = !name
      ? 'Vul een naam in.'
      : !slug(name)
        ? 'De naam heeft minstens één letter of cijfer nodig.'
        : same
          ? `Er is al een sectie ${name}.`
          : '';
    if (wrong) {
      problem.textContent = wrong;
      problem.hidden = false;
      naam.focus();
      return;
    }
    const icon = emoji.value.trim();
    try {
      const saved = await saveSchool((s) => {
        if (o.sectie === undefined) return addSectie(s, name, icon);
        const now = s.secties?.[o.sectie];
        if (!now) throw new Error('Deze sectie is intussen door iemand anders verwijderd.');
        const next = { ...now, naam: name, emoji: icon || null };
        return { ...s, secties: { ...s.secties, [o.sectie]: next } };
      });
      if (!saved) return;
    } catch (e) {
      reportSave(e);
      return;
    }
    d.close();
    toast(old ? `Sectie ${name} opgeslagen.` : `Sectie ${name} toegevoegd.`, 'success');
    await o.onSaved();
  };
  const start = [naam.value, emoji.value].join('\n');
  const d = openDialog({
    title: old ? 'Naam en emoji' : 'Sectie toevoegen',
    size: 'md',
    dialogId: 'sectie-modal',
    body: h(
      'div',
      { class: 'vak-form' },
      !old &&
        h(
          'p',
          { class: 'inst-card__line' },
          'Een sectie is waarvoor docenten inloggen. Deel er daarna vakken in en kies bij Gebruikers wie ervoor inlogt.',
        ),
      formRow('Naam', naam, { forId: 'sectie-naam' }),
      formRow('Emoji', h('div', { class: 'sectie-emoji' }, emoji, grid), {
        forId: 'sectie-emoji',
        hint: 'Staat op de tegel van het inlogscherm.',
      }),
      problem,
    ),
    footer: [
      { label: 'Annuleren', onClick: 'close' },
      { label: old ? 'Opslaan' : 'Toevoegen', variant: 'primary', id: 'save', onClick: save },
    ],
  });
  d.setGuard(() => [naam.value, emoji.value].join('\n') !== start);
}
