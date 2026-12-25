// SPDX-License-Identifier: AGPL-3.0-or-later

// The suggested onderwerpen (M5 decisions 37, 39, 40, 90-92): checks the hand-kept list
// onderwerpen-bron.json and writes crates/maatwerk-core/assets/eindtermen/onderwerpen.json.
//
//   node tools/eindtermen/onderwerpen.mjs
//
// The names are Maatwerk's own; only the item numbers point to the syllabi. No syllabus text, also
// not reworded, belongs in either file (decision 90). The yearly work: docs/process/yearly-update.md.
//
// onderwerpen-bron.json:
//   syllabi     the examenjaren of the syllabi that the item numbers were checked against
//   verwijderd  ids that were removed for good, with the reason; an id is never used again
//   programmas  per programme of programmas.json, per code of a subdomein (or of a domein without
//               subdomeinen, decision 37):
//     items         how many numbered items the syllabus has here, 0 when none; absent only where
//                   there is no syllabus (schoolexamen)
//     weggelaten    item numbers without an onderwerp, on purpose, with the reason
//     reden         why there is no onderwerp at all (only with an empty list)
//     onderwerpen   id, naam, items, and vanaf/tm (first and last examenjaar) where known
//
// To end an onderwerp give it a `tm`; do not take it out: a school may use it (decision 41).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUT as PROGRAMMAS_JSON, controleerIds } from './examenprogramma.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BRON_JSON = join(HERE, 'onderwerpen-bron.json');
export const OUT = resolve(HERE, '../../crates/maatwerk-core/assets/eindtermen/onderwerpen.json');
export const MAX_NAAM = 40;

export const leesBron = () => JSON.parse(readFileSync(BRON_JSON, 'utf8'));

/** The source line of the app, word for word as the user approved it (decision 90). */
export const vermelding = ([eerste, ...rest]) =>
  `De namen van de onderwerpen zijn van Maatwerk. De nummers verwijzen naar de syllabi centraal examen ${[eerste, ...rest].join(' en ')} van het College voor Toetsen en Examens (examenblad.nl). Het CvTE is niet betrokken bij Maatwerk.`;

/** Where onderwerpen can hang: the subdomeinen, and the domeinen without any (decision 37). */
const plaatsen = (programma) =>
  programma.domeinen.flatMap((d) => (d.subdomeinen?.length ? d.subdomeinen : [d]));

/** Refuses a key that is not known: a misspelt `tm` would never end the onderwerp. */
function controleerSleutels(object, bekend, waar) {
  const vreemd = Object.keys(object).filter((k) => !bekend.includes(k));
  if (vreemd.length) throw new Error(`${waar}: unknown key ${vreemd.join(', ')}`);
}

const isJaar = (j) => j === null || (Number.isInteger(j) && j >= 2020 && j <= 2100);

function controleerNaam(naam, waar) {
  const fout = (f) => {
    throw new Error(`${waar}: "${naam}" ${f}`);
  };
  if (typeof naam !== 'string' || naam !== naam.replace(/\s+/g, ' ').trim() || !naam) {
    fout('is empty or has loose spaces');
  }
  if ([...naam].length > MAX_NAAM) fout(`has ${[...naam].length} characters, at most ${MAX_NAAM}`);
  if (!/^[\p{Lu}\d]/u.test(naam)) fout('does not start with a capital');
  if (naam.endsWith('.')) fout('ends with a full stop');
}

/** One subdomein: every item of the syllabus has an onderwerp or is left out, never both. */
function controleerItems(deel, examen, waar) {
  if (deel.items === undefined && examen?.includes('CE')) {
    throw new Error(`${waar}: "items" is missing; 0 when the syllabus has no numbered items here`);
  }
  const weg = new Set();
  for (const w of deel.weggelaten ?? []) {
    controleerSleutels(w, ['items', 'reden'], waar);
    if (!w.reden) throw new Error(`${waar}: items left out without a reason`);
    for (const n of w.items) weg.add(n);
  }
  const lopend = deel.onderwerpen.filter((o) => (o.tm ?? null) === null);
  const gedekt = new Set(lopend.flatMap((o) => o.items ?? []));
  const alle = Array.from({ length: deel.items ?? 0 }, (_, i) => i + 1);
  // An onderwerp that has ended may point to a number that is gone.
  const onbekend = [...gedekt, ...weg].filter((n) => !alle.includes(n));
  if (onbekend.length) throw new Error(`${waar}: no item ${onbekend.join(', ')} in the syllabus`);
  const dubbel = [...weg].filter((n) => gedekt.has(n));
  if (dubbel.length) throw new Error(`${waar}: item ${dubbel.join(', ')} left out and used`);
  const open = alle.filter((n) => !gedekt.has(n) && !weg.has(n));
  if (open.length) throw new Error(`${waar}: item ${open.join(', ')} has no onderwerp`);
}

/** The checked list, with the ids of programmas.json for the codes. */
export function bouw(bron, catalogus) {
  controleerSleutels(bron, ['syllabi', 'verwijderd', 'programmas'], 'onderwerpen-bron.json');
  if (!bron.verwijderd) throw new Error('"verwijderd" is missing; {} when no id was removed');
  for (const [id, reden] of Object.entries(bron.verwijderd)) {
    if (!reden?.trim()) throw new Error(`${id} was removed without a reason`);
  }
  const ids = new Set();
  const lijsten = Object.entries(bron.programmas).map(([id, lijst]) => {
    const programma = catalogus.programmas.find((p) => p.id === id);
    if (!programma) throw new Error(`${id} is not in programmas.json`);
    controleerSleutels(lijst, ['onderdelen'], id);
    const plekken = plaatsen(programma);
    for (const code of Object.keys(lijst.onderdelen)) {
      if (!plekken.some((s) => s.code === code)) {
        throw new Error(`${id}: there is no ${code} to put onderwerpen under`);
      }
    }
    const onderwerpen = plekken.flatMap((plek) => {
      const waar = `${id} ${plek.code}`;
      const deel = lijst.onderdelen[plek.code];
      if (!deel) throw new Error(`${waar}: missing; without onderwerpen it needs a reason`);
      controleerSleutels(deel, ['items', 'weggelaten', 'reden', 'onderwerpen'], waar);
      if ((deel.onderwerpen.length === 0) !== Boolean(deel.reden)) {
        throw new Error(`${waar}: "reden" is for a list without onderwerpen, and needed there`);
      }
      controleerItems(deel, plek.examen, waar);
      const namen = new Set();
      return deel.onderwerpen.map((o) => {
        controleerSleutels(o, ['id', 'naam', 'items', 'vanaf', 'tm'], `${waar}: ${o.id}`);
        const { id: eigen, naam, items = [], vanaf = null, tm = null } = o;
        controleerNaam(naam, waar);
        const nummer = eigen?.startsWith(`${id}-`) ? eigen.slice(id.length + 1) : '';
        if (!/^\d{3}$/.test(nummer)) throw new Error(`${waar}: id "${eigen}" is not ${id}-000`);
        if (ids.has(eigen)) throw new Error(`${waar}: id ${eigen} is used twice`);
        if (bron.verwijderd[eigen]) throw new Error(`${waar}: id ${eigen} was removed for good`);
        ids.add(eigen);
        if (!isJaar(vanaf) || !isJaar(tm) || (vanaf !== null && tm !== null && vanaf > tm)) {
          throw new Error(`${waar}: ${eigen} has examenjaren ${vanaf} to ${tm}`);
        }
        const sleutel = naam.toLowerCase();
        if (tm === null && namen.has(sleutel)) throw new Error(`${waar}: "${naam}" stands twice`);
        if (tm === null) namen.add(sleutel);
        if (new Set(items).size !== items.length) throw new Error(`${waar}: ${eigen} items twice`);
        return {
          id: eigen,
          onder: plek.id,
          naam,
          syllabus: [...items].sort((a, b) => a - b).map((n) => `${plek.code}.${n}`),
          vanaf,
          tm,
        };
      });
    });
    return { programma: id, onderwerpen };
  });
  return {
    bron: { vermelding: vermelding(bron.syllabi), syllabi: bron.syllabi },
    lijsten,
  };
}

/** The JSON text: one onderwerp per line, for small diffs. */
export function render({ bron, lijsten }) {
  const blok = lijsten.map(
    ({ programma, onderwerpen }) =>
      ` {"programma":${JSON.stringify(programma)},"onderwerpen":[\n${onderwerpen
        .map((o) => `  ${JSON.stringify(o)}`)
        .join(',\n')}]}`,
  );
  return `{"bron":${JSON.stringify(bron)},"lijsten":[\n${blok.join(',\n')}]}\n`;
}

const alle = (uit) => uit.lijsten.flatMap((l) => l.onderwerpen);
const alleIds = (uit) => alle(uit).map((o) => o.id);

/**
 * The ids that have another name or place than in the shipped file, as lines for a person to read:
 * a school that uses the id gets the new meaning, so another subject needs a new id.
 */
export function veranderd(oud, nieuw) {
  const eerst = new Map(alle(oud).map((o) => [o.id, o]));
  return alle(nieuw).flatMap((o) => {
    const was = eerst.get(o.id);
    if (!was) return [];
    return [
      ...(was.naam === o.naam ? [] : [`${o.id}: "${was.naam}" is now "${o.naam}"`]),
      ...(was.onder === o.onder
        ? []
        : [`${o.id}: "${o.naam}" moved to another part of the programme`]),
    ];
  });
}

function main() {
  const bron = leesBron();
  const uit = bouw(bron, JSON.parse(readFileSync(PROGRAMMAS_JSON, 'utf8')));
  if (existsSync(OUT)) {
    const oud = JSON.parse(readFileSync(OUT, 'utf8'));
    controleerIds(alleIds(oud), alleIds(uit), bron.verwijderd);
    const anders = veranderd(oud, uit);
    if (anders.length) {
      console.log('Changed under the same id; another subject needs a new id:');
      for (const regel of anders) console.log(`  ${regel}`);
    }
  } else console.log(`no ${OUT} to compare the ids with`);
  writeFileSync(OUT, render(uit));
  for (const l of uit.lijsten) console.log(`${l.programma}: ${l.onderwerpen.length} onderwerpen`);
  console.log(`${OUT}: ${alleIds(uit).length} onderwerpen`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`onderwerpen: ${e.message}`);
    process.exit(1);
  }
}
