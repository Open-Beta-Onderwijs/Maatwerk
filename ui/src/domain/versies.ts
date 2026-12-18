// SPDX-License-Identifier: AGPL-3.0-or-later

// Opdracht versions (step 52, decisions 132 and 146-156; docs/archive/phase-2/design/step-52-versies.md):
// `versie` (one letter A-Z) and `versieGroep` (the id of the opdracht that started the group).
// The rules are `maatwerk-core::versies`; the core checks every write. This module mirrors them
// for the mock and gives the screens the groups, the next letter and the texts.

/** The fields this module reads. */
export interface Versioned {
  id: string;
  naam?: string;
  versie?: unknown;
  versieGroep?: unknown;
}

/** The first opdracht with a `versie` raises `minAppVersion` to this (decision 156). */
export const VERSIES_MIN_APP_VERSION = '0.45.0';

const LETTER = /^[A-Z]$/;
const OPDRACHT_ID = /^[A-Za-z0-9_-]+$/;

const present = (v: unknown) => v !== undefined && v !== null;

/** The opdracht's letter when it is a valid one. */
export function letterOf(o: Versioned | undefined): string | null {
  return typeof o?.versie === 'string' && LETTER.test(o.versie) ? o.versie : null;
}

/** The opdracht's group id, when it has one (not checked). */
export function groupOf(o: Versioned | undefined): string | null {
  return typeof o?.versieGroep === 'string' ? o.versieGroep : null;
}

/** As the core's `versie_problem`: what is wrong with the two fields on their own, in Dutch. */
export function versieProblem(o: Versioned): string | null {
  if (present(o.versie) && !letterOf(o))
    return `Versie moet één hoofdletter A tot en met Z zijn, niet ${JSON.stringify(o.versie)}.`;
  if (!present(o.versieGroep)) return null;
  const g = o.versieGroep;
  if (typeof g !== 'string' || !OPDRACHT_ID.test(g))
    return `versieGroep is geen geldige opdracht-id: ${JSON.stringify(g)}.`;
  if (!present(o.versie))
    return `Deze opdracht hoort bij versiegroep ${g} en heeft dus een versieletter nodig.`;
  return null;
}

/** The letter after the highest of `taken`; "A" when none; null after "Z" (decision 152). */
export function nextLetter(taken: Iterable<string>): string | null {
  const max = [...taken].sort().at(-1);
  if (!max) return 'A';
  if (max === 'Z') return null;
  return String.fromCharCode(max.charCodeAt(0) + 1);
}

/** A free letter to suggest after `taken`: the next one, else the first gap. */
function suggestLetter(taken: string[]): string | null {
  return (
    nextLetter(taken) ?? [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !taken.includes(c)) ?? null
  );
}

/** The sorted letters of `group` among `all` (every opdracht, other vakken too), without `skip`. */
export function groupLetters(all: Versioned[], group: string, skip?: string): string[] {
  return all
    .filter((o) => groupOf(o) === group && o.id !== skip)
    .map(letterOf)
    .filter((l): l is string => l !== null)
    .sort();
}

/** As the core: the refusal for `o` taking a letter another version of its group has. */
export function duplicateProblem(all: Versioned[], o: Versioned): string | null {
  const group = groupOf(o);
  const letter = letterOf(o);
  if (!group || !letter) return null;
  const taken = groupLetters(all, group, o.id);
  if (!taken.includes(letter)) return null;
  const free = suggestLetter(taken);
  return free
    ? `Versie ${letter} bestaat al in deze groep. Kies een andere letter, bijvoorbeeld ${free}.`
    : `Versie ${letter} bestaat al in deze groep en er is geen letter meer vrij.`;
}

/** The letter "Versie toevoegen" on `o` would give (a lone opdracht keeps its own or is A). */
export function addLetter(all: Versioned[], o: Versioned): string | null {
  const group = groupOf(o);
  const taken = group ? groupLetters(all, group, o.id) : [];
  taken.push(letterOf(o) ?? 'A');
  return nextLetter(taken);
}

/** "Krachten ontbinden · Versie B" (spec 4: a version named outside its card). */
export function versionName(o: Versioned): string {
  const letter = letterOf(o);
  return letter ? `${o.naam ?? ''} · Versie ${letter}` : (o.naam ?? '');
}

/**
 * The shown items as groups in the order of `shown` (decision 155: only the versions in scope;
 * a group with one left looks like a lone card). Each group's versions are in letter order; the
 * group takes the place of its first member in `shown`.
 */
export function groupVersions<T extends Versioned>(shown: T[]): T[][] {
  const out: T[][] = [];
  const byGroup = new Map<string, T[]>();
  for (const o of shown) {
    const g = groupOf(o);
    if (!g) {
      out.push([o]);
      continue;
    }
    const list = byGroup.get(g);
    if (list) list.push(o);
    else {
      const fresh = [o];
      byGroup.set(g, fresh);
      out.push(fresh);
    }
  }
  for (const list of byGroup.values())
    list.sort((a, b) => (letterOf(a) ?? '').localeCompare(letterOf(b) ?? ''));
  return out;
}

/** "A, B en C". */
function joinNl(parts: string[]): string {
  return parts.length <= 1
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} en ${parts.at(-1)}`;
}

/** The texts of the delete dialog of version `o` (spec 7, decisions 152 and 156). */
export interface DeleteVersionText {
  title: string;
  message: string;
  /** The group's letters in order, the deleted one marked. */
  letters: { letter: string; deleted: boolean }[];
  /** "A en C blijven". */
  left: string;
  explain: string;
}

export function deleteVersionText(all: Versioned[], o: Versioned): DeleteVersionText | null {
  const letter = letterOf(o);
  const group = groupOf(o);
  if (!letter || !group) return null;
  const rest = groupLetters(all, group, o.id);
  // The last version of its group: nothing stays, so the plain dialog (review 52 m2).
  if (!rest.length) return null;
  const next = nextLetter(rest);
  const restNames = joinNl(rest.map((l) => `Versie ${l}`));
  const stays = rest.length === 1 ? 'blijft zoals hij is' : 'blijven zoals ze zijn';
  return {
    title: `Versie ${letter} verwijderen?`,
    message: `${versionName(o)} wordt verwijderd, met het bijbehorende Typst-bestand.`,
    letters: [...rest, letter].sort().map((l) => ({ letter: l, deleted: l === letter })),
    left: `${joinNl(rest)} ${rest.length === 1 ? 'blijft' : 'blijven'}`,
    explain: [
      `${restNames} ${stays}: de letters schuiven niet op.`,
      next ? `Een nieuwe versie wordt Versie ${next}.` : '',
      `Toetsen die Versie ${letter} gebruiken, houden hun cijfers.`,
    ]
      .filter(Boolean)
      .join(' '),
  };
}
