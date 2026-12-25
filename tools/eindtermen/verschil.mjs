// SPDX-License-Identifier: AGPL-3.0-or-later

// The yearly comparison of two syllabi (M5.3 c): which items are new, gone, moved or changed, and
// which onderwerpen of onderwerpen-bron.json they touch. It gives a list for a person to judge and
// changes nothing.
//
//   pdftotext -layout <syllabus>.pdf <syllabus>.txt      # for both years, outside the repo
//   node tools/eindtermen/verschil.mjs --programma wiskunde-b-vwo --oud 2027.txt --nieuw 2028.txt
//   ... --toon                                           # with the item texts, on the screen only
//
// The syllabi are not ours (M5 decision 90): keep the PDFs, the texts and the output of --toon out
// of the repo. Without --toon the output holds item numbers and our own names only.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leesBron } from './onderwerpen.mjs';

const KOP = /^\s*(?:Sub ?domein|Domein|\d+\s+DOMEIN)\s+([A-Z]\d*)(?![A-Za-z0-9])/;
const NUMMER = /^\s*(\d{1,2})(?:\.?\s+(\S.*)|\.?)$/;
/** Running headers and footers: they hold the year, so every item over a page break would differ. */
const PAGINA =
  /^\s*(\S.*\bsyllabus centraal examen 20\d\d\b.*|syllabus\b.*\b20\d\d\b.*|Pagina \d+ van \d+|Versie \d+\b.*|\d+ van \d+)\s*$/i;

/** Two texts are the same item from this share of common words, surely another below OTHER. */
const SAME = 0.75;
const OTHER = 0.35;

/**
 * The numbered items of a syllabus text as `Map` of `B5.1` to text. The specifications run from
 * the first heading "Subdomein(en) A1" (or "Domein A" when there is none) to the last heading
 * "Bijlage 1". Within a heading an item starts at a line with the next number, so a number in a
 * formula rarely counts.
 */
export function items(tekst) {
  const regels = tekst.replaceAll('\f', '\n').split(/\r?\n/);
  const einde = regels.findLastIndex((r) => /^\s*Bijlage 1\b/i.test(r) && !/\s\d+\s*$/.test(r));
  const deel = regels.slice(0, einde < 0 ? undefined : einde);
  let begin = deel.findIndex((r) => /^\s*Sub ?domein(en)?\s+A1\b/.test(r));
  if (begin < 0) begin = deel.findIndex((r) => /^\s*(\d+\s+)?Domein\s+A\b/i.test(r));
  if (begin < 0) throw new Error('no heading of domein A found: is this the text of a syllabus?');

  const uit = new Map();
  let kop = null;
  let nummer = 0;
  for (const regel of deel.slice(begin)) {
    if (PAGINA.test(regel)) continue;
    const k = KOP.exec(regel);
    if (k) {
      if (k[1] !== kop) nummer = 0;
      kop = k[1];
      continue;
    }
    if (!kop) continue;
    const n = NUMMER.exec(regel);
    if (n && Number(n[1]) === nummer + 1) {
      nummer += 1;
      uit.set(`${kop}.${nummer}`, (n[2] ?? '').trim());
    } else if (nummer > 0 && regel.trim()) {
      const id = `${kop}.${nummer}`;
      uit.set(id, `${uit.get(id)} ${regel.trim()}`.trim());
    }
  }
  return uit;
}

/** A text without what the layout changes: spaces, capitals, the mark at the end of a list item. */
const kaal = (s) =>
  s
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[;.,]$/, '');
const woorden = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The share of common words of two texts (Dice, with repeats): 1 the same words, 0 none. */
export function gelijkenis(a, b) {
  const [x, y] = [woorden(a), woorden(b)];
  if (x.length + y.length === 0) return 1;
  const over = new Map();
  for (const w of x) over.set(w, (over.get(w) ?? 0) + 1);
  let samen = 0;
  for (const w of y) {
    const n = over.get(w) ?? 0;
    if (n > 0) {
      samen += 1;
      over.set(w, n - 1);
    }
  }
  return (2 * samen) / (x.length + y.length);
}

/**
 * Last year against this year. `nieuw` and `vervallen`: items of one year only. `verplaatst`: the
 * same text under another number. `gewijzigd`: the same number, the words differ. `tekens`: the same
 * words, but a sign (`<` for `>`) or the order differs. `onzeker`: the
 * same number but hardly the same text, or a moved item that also changed.
 */
export function vergelijk(oud, nieuw) {
  const uit = {
    gelijk: 0,
    tekens: [],
    gewijzigd: [],
    verplaatst: [],
    onzeker: [],
    nieuw: [],
    vervallen: [],
  };
  const [restOud, restNieuw] = [new Map(oud), new Map(nieuw)];
  const klaar = (o, n) => {
    restOud.delete(o);
    restNieuw.delete(n);
  };
  for (const [id, tekst] of oud) {
    if (!nieuw.has(id)) continue;
    const g = gelijkenis(tekst, nieuw.get(id));
    if (g === 1 && kaal(tekst) === kaal(nieuw.get(id))) uit.gelijk += 1;
    else if (g === 1) uit.tekens.push({ oud: id, nieuw: id, gelijkenis: g });
    else if (g >= SAME) uit.gewijzigd.push({ oud: id, nieuw: id, gelijkenis: g });
    else continue;
    klaar(id, id);
  }
  // What is left, best match first: an item that moved, or one that a person must look at.
  const paren = [];
  for (const [o, a] of restOud) {
    for (const [n, b] of restNieuw) {
      const g = gelijkenis(a, b);
      if (g >= OTHER) paren.push({ oud: o, nieuw: n, gelijkenis: g });
    }
  }
  paren.sort((p, q) => q.gelijkenis - p.gelijkenis);
  for (const p of paren) {
    if (!restOud.has(p.oud) || !restNieuw.has(p.nieuw)) continue;
    (p.gelijkenis >= SAME && p.oud !== p.nieuw ? uit.verplaatst : uit.onzeker).push(p);
    klaar(p.oud, p.nieuw);
  }
  uit.vervallen = [...restOud.keys()];
  uit.nieuw = [...restNieuw.keys()];
  return uit;
}

/** The report as text. `lijst`: the programme of onderwerpen-bron.json, or null without one. */
export function rapport(v, lijst, teksten) {
  const namen = (item) => {
    const raak = [];
    for (const [code, deel] of Object.entries(lijst?.onderdelen ?? {})) {
      for (const o of deel.onderwerpen) {
        if ((o.items ?? []).some((n) => `${code}.${n}` === item)) raak.push(`${o.naam} (${o.id})`);
      }
    }
    return raak.length ? raak.join('; ') : 'geen onderwerp';
  };
  const toon = (oud, nieuw) =>
    teksten
      ? [
          oud && `      oud:   ${teksten.oud.get(oud)}`,
          nieuw && `      nieuw: ${teksten.nieuw.get(nieuw)}`,
        ].filter(Boolean)
      : [];
  const pct = (g) => `${Math.floor(g * 100)}%`;
  const blok = (kop, regels) => [`${kop}: ${regels.length}`, ...regels.flat()];
  const paar = (p) => [
    `  ${p.oud === p.nieuw ? p.oud : `${p.oud} -> ${p.nieuw}`} (${pct(p.gelijkenis)}): ${namen(p.oud)}`,
    ...toon(p.oud, p.nieuw),
  ];
  return [
    `Gelijk: ${v.gelijk}`,
    ...blok(
      'Nieuw (is er een nieuwe naam nodig?)',
      v.nieuw.map((n) => [`  ${n}`, ...toon(null, n)]),
    ),
    ...blok(
      'Vervallen (onderwerp beëindigen met tm?)',
      v.vervallen.map((o) => [`  ${o}: ${namen(o)}`, ...toon(o, null)]),
    ),
    ...blok('Verplaatst (nummer aanpassen)', v.verplaatst.map(paar)),
    ...blok('Gewijzigd (klopt de naam nog?)', v.gewijzigd.map(paar)),
    ...blok('Alleen tekens of volgorde (vergelijk in de pdf)', v.tekens.map(paar)),
    ...blok('Onzeker (zelf lezen)', v.onzeker.map(paar)),
  ].join('\n');
}

/**
 * Slips of the parser: `mist`, the items that the list counts and the text lacks; `extra`, those of
 * a counted part that only the text has (a new item, or a footnote taken for one).
 */
export function buitenLijst(lijst, gevonden) {
  const geteld = Object.entries(lijst.onderdelen).filter(([, d]) => d.items !== undefined);
  const nummers = new Set(
    geteld.flatMap(([code, d]) => Array.from({ length: d.items }, (_, i) => `${code}.${i + 1}`)),
  );
  const codes = new Set(geteld.map(([code]) => code));
  return {
    mist: [...nummers].filter((n) => !gevonden.has(n)),
    extra: [...gevonden.keys()].filter((n) => codes.has(n.split('.')[0]) && !nummers.has(n)),
  };
}

function main(argv) {
  const optie = (naam) => {
    const i = argv.indexOf(`--${naam}`);
    if (i < 0 || !argv[i + 1]) throw new Error(`--${naam} is missing`);
    return argv[i + 1];
  };
  const [programma, oudPad, nieuwPad] = ['programma', 'oud', 'nieuw'].map(optie);
  for (const p of [oudPad, nieuwPad]) if (!existsSync(p)) throw new Error(`${p} does not exist`);
  const lijst = leesBron().programmas[programma];
  if (!lijst) throw new Error(`${programma} has no list in onderwerpen-bron.json`);
  const oud = items(readFileSync(oudPad, 'utf8'));
  const nieuw = items(readFileSync(nieuwPad, 'utf8'));
  console.log(`${programma}: ${oud.size} items against ${nieuw.size}`);
  console.log(
    rapport(vergelijk(oud, nieuw), lijst, argv.includes('--toon') ? { oud, nieuw } : null),
  );
  const { mist, extra } = buitenLijst(lijst, nieuw);
  if (mist.length)
    console.log(`In onderwerpen-bron.json, not found in the new text: ${mist.join(', ')}`);
  if (extra.length)
    console.log(
      `In the new text, not in onderwerpen-bron.json (new, or a footnote): ${extra.join(', ')}`,
    );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`verschil: ${e.message}`);
    process.exit(1);
  }
}
