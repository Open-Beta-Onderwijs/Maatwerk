// SPDX-License-Identifier: AGPL-3.0-or-later

// The vak catalogue (M3 decisions 33, 34, 60): Bijlage VI of the Regeling codetabellen vo, vso en
// mbo (BWBR0048579), the havo/vwo and vmbo vakcode tables, converted to
// crates/maatwerk-core/assets/vakcodes/bijlage-vi.json. Law texts carry no copyright (Auteurswet
// art. 11). Run it when the regeling changes; the JSON ships with the next release.
//
//   node tools/vakcodes/vakcodes.mjs                  # the latest one the manifest names, not always the newest
//   node tools/vakcodes/vakcodes.mjs --datum 2026-10-22   # the version in force on that date
//   node tools/vakcodes/vakcodes.mjs --xml <file>     # a downloaded BWB XML, offline
//
// The XML comes from the BWB repository (the same text as wetten.overheid.nl). The parser checks
// the table titles and header rows and refuses a layout it does not know.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BWB = 'BWBR0048579';
const REPO = `https://repository.officiele-overheidspublicaties.nl/bwb/${BWB}`;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const OUT = resolve(ROOT, 'crates/maatwerk-core/assets/vakcodes/bijlage-vi.json');

/** The two tables, their columns as `[heading, field]` (codes first, then exam years). */
const LAYOUTS = {
  'Vakcodetabel havo/vwo': {
    key: 'havoVwo',
    soorten: ['havo', 'vwo'],
    // The second header row; the code columns sit under "Code profiel vakken" (one cell).
    header: [
      'Wettelijke vaknaam',
      'Roepnaam',
      'Afk.',
      'Code profiel vakken',
      '',
      'Examenjaar vanaf',
      'Examenjaar t/m',
      'Bezem klas in',
      'Examenjaar vanaf',
      'Examenjaar t/m',
      'Bezemklas in',
    ],
    // Per soort its exam-year columns (1-based): havo 6-8, vwo 9-11.
    years: { havo: 6, vwo: 9 },
  },
  'Vakcodetabel vmbo': {
    key: 'vmbo',
    soorten: ['bb', 'kb', 'gl', 'tl'],
    header: [
      'Wettelijke vaknaam',
      'Roepnaam',
      'Afk.',
      'BB',
      'KB',
      'GL',
      'TL',
      'Examenjaar vanaf',
      'Examenjaar t/m',
      'Bezemklas in',
    ],
    // One set of exam years for every leerweg.
    years: { bb: 8, kb: 8, gl: 8, tl: 8 },
  },
};

/** Section headings (bold rows, and one plain row in the vmbo table) and their `groep`. */
const GROEPEN = [
  [/^algemene vakken$/i, 'algemeen'],
  [/^vakken waarvoor een individuele licentie van OCW vereist is$/i, 'ocwLicentie'],
  [/^vakken BES$/i, 'bes'],
  [/^beroepsgerichte vakken vmbo$/i, 'beroepsgericht'],
  [/^praktijkgerichte vakken$/i, 'praktijkgericht'],
];

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** The rows of one `<table>`: per row the cells by column number (1-based), with their marks. */
function tableRows(xml) {
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
    const cells = {};
    for (const e of row[1].matchAll(/<entry\b([^>]*?)(?:\/>|>([\s\S]*?)<\/entry>)/g)) {
      const col = Number((e[1].match(/(?:colname|namest)="col(\d+)"/) ?? [])[1]);
      const body = e[2] ?? '';
      const text = [...body.matchAll(/<al>([\s\S]*?)<\/al>/g)].map((a) => decode(a[1])).join(' ');
      const marks = [...body.matchAll(/<nadruk\b[^>]*type="([^"]+)"/g)].map((m) => m[1]);
      cells[col] = { text, marks };
    }
    return cells;
  });
}

const year = (s, where) => {
  if (s === '' || /^n\.v\.t\.$/i.test(s)) return null;
  if (!/^\d{4}$/.test(s)) throw new Error(`${where}: examenjaar "${s}" is not a year`);
  return Number(s);
};

/** One table to its vakken. Throws on a layout the converter does not know. */
export function parseTable(title, xml) {
  const layout = LAYOUTS[title];
  if (!layout) throw new Error(`unknown table "${title}"`);
  const rows = tableRows(xml);
  const headerRow = rows.find((r) => r[1]?.text === layout.header[0]);
  if (!headerRow) throw new Error(`${title}: no header row "${layout.header[0]}"`);
  const header = layout.header.map((_, i) => headerRow[i + 1]?.text ?? '');
  if (JSON.stringify(header) !== JSON.stringify(layout.header)) {
    throw new Error(`${title}: header changed: ${JSON.stringify(header)}`);
  }
  const codeCols = layout.soorten.map((_, i) => 4 + i);
  const vakken = [];
  let groep = null;
  let kop = null;
  for (const [n, r] of rows.slice(rows.indexOf(headerRow) + 1).entries()) {
    const cell = (c) => r[c]?.text ?? '';
    const where = `${title} row ${n + 1} ("${cell(1)}")`;
    const codes = codeCols.map(cell);
    if (codes.every((c) => c === '' || /^(havo|vwo|vakcode)$/i.test(c))) {
      // A heading or an empty row.
      if (cell(1) === '') continue;
      const g = GROEPEN.find(([re]) => re.test(cell(1)));
      if (g) {
        [, groep] = g;
        kop = null;
      } else if (r[1].marks.includes('cur')) {
        kop = cell(1);
      } else {
        throw new Error(`${where}: a heading the converter does not know`);
      }
      continue;
    }
    if (!groep) throw new Error(`${where}: a vak before the first heading`);
    const set = [...new Set(codes.filter(Boolean))];
    if (set.length !== 1 || !/^\d{4}$/.test(set[0])) {
      throw new Error(`${where}: codes ${JSON.stringify(codes)} are not one 4-digit code`);
    }
    const soorten = {};
    for (const [i, s] of layout.soorten.entries()) {
      if (codes[i] === '') continue;
      const c = layout.years[s];
      soorten[s] = {
        vanaf: year(cell(c), where),
        tm: year(cell(c + 1), where),
        bezemklas: year(cell(c + 2), where),
      };
    }
    const naam = cell(1);
    vakken.push({
      code: set[0],
      naam,
      roepnaam: cell(2),
      afkorting: cell(3),
      groep,
      ...(kop ? { kop } : {}),
      beproeving: /^beproeving\b/i.test(naam),
      soorten,
    });
  }
  // A vak may sit in two rows with other years per column (vmbo "edelmetaal bewerken" 1337: kb
  // and gl from 2023, bb from 2026): one vak, its columns merged. Anything else is an error.
  const byCode = new Map();
  const merged = [];
  for (const v of vakken) {
    const first = byCode.get(v.code);
    if (!first) {
      byCode.set(v.code, v);
      merged.push(v);
      continue;
    }
    const overlap = Object.keys(v.soorten).some((s) => s in first.soorten);
    const same = ['naam', 'roepnaam', 'afkorting', 'groep', 'kop', 'beproeving'].every(
      (k) => first[k] === v[k],
    );
    if (overlap || !same) {
      throw new Error(`${title}: code ${v.code} twice ("${first.naam}", "${v.naam}")`);
    }
    first.soorten = Object.fromEntries(
      layout.soorten
        .filter((s) => s in first.soorten || s in v.soorten)
        .map((s) => [s, first.soorten[s] ?? v.soorten[s]]),
    );
  }
  return merged;
}

/** The whole regeling XML to the catalogue object. */
export function parseRegeling(xml, { xmlUrl }) {
  const start = xml.search(/<bijlage\b[^>]*label="Bijlage VI"/);
  if (start < 0) throw new Error('no Bijlage VI');
  const end = xml.indexOf('</bijlage>', start);
  const bijlage = xml.slice(start, end);
  const inwerking = (bijlage.match(/^<bijlage\b[^>]*\binwerking="([\d-]+)"/) ?? [])[1];
  if (!inwerking) throw new Error('Bijlage VI has no inwerking date');
  const out = {
    bron: {
      regeling: 'Regeling codetabellen vo, vso en mbo, bijlage VI',
      bwb: BWB,
      geldigVanaf: inwerking,
      url: `https://wetten.overheid.nl/${BWB}/${inwerking}#BijlageVI`,
      xml: xmlUrl,
    },
  };
  for (const t of bijlage.matchAll(/<table\b[\s\S]*?<\/table>/g)) {
    const title = decode((t[0].match(/<title>([\s\S]*?)<\/title>/) ?? [, ''])[1]);
    if (LAYOUTS[title]) out[LAYOUTS[title].key] = parseTable(title, t[0]);
  }
  for (const { key } of Object.values(LAYOUTS)) {
    if (!out[key]) throw new Error(`Bijlage VI has no table for ${key}`);
  }
  return out;
}

/** The JSON text: the header indented, one vak per line (small diffs when the regeling changes). */
export function render(cat) {
  const list = (vs) => `[\n${vs.map((v) => `    ${JSON.stringify(v)}`).join(',\n')}\n  ]`;
  return (
    `{\n  "bron": ${JSON.stringify(cat.bron, null, 2).replace(/\n/g, '\n  ')},\n` +
    `  "havoVwo": ${list(cat.havoVwo)},\n` +
    `  "vmbo": ${list(cat.vmbo)}\n}\n`
  );
}

/** The manifest item in force on `datum` (YYYY-MM-DD), or the latest one. */
export function pickItem(manifest, datum) {
  if (!datum) {
    const latest = (manifest.match(/_latestItem="([^"]+)"/) ?? [])[1];
    if (!latest) throw new Error('manifest has no _latestItem');
    return latest;
  }
  const items = [...manifest.matchAll(/<expression label="([^"]+)">([\s\S]*?)<\/expression>/g)]
    .map(([, label, body]) => ({
      label,
      from: (body.match(/<datum_inwerkingtreding>([\d-]+)</) ?? [])[1],
      to: (body.match(/<einddatum>([\d-]+)</) ?? [])[1] ?? '9999-12-31',
      item: (body.match(/<item label="([^"]+\.xml)"/) ?? [])[1],
    }))
    .filter((e) => e.item && e.from <= datum && datum <= e.to);
  if (!items.length) throw new Error(`no version in force on ${datum}`);
  // The last expression of that date wins (a later _1 corrects an earlier _0).
  const e = items[items.length - 1];
  return `${e.label}/xml/${e.item}`;
}

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'maatwerk-vakcodes-tool' } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}

async function main(argv) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    if (i < 0) return null;
    if (!argv[i + 1]) throw new Error(`${name} needs a value`);
    return argv[i + 1];
  };
  let xml;
  let xmlUrl;
  const file = arg('--xml');
  if (file) {
    xml = readFileSync(file, 'utf8');
    xmlUrl = arg('--url') ?? `${REPO}/`;
  } else {
    const item = pickItem(await get(`${REPO}/manifest.xml`), arg('--datum'));
    xmlUrl = `${REPO}/${item}`;
    xml = await get(xmlUrl);
  }
  const cat = parseRegeling(xml, { xmlUrl });
  writeFileSync(OUT, render(cat));
  console.log(
    `${OUT}: in force from ${cat.bron.geldigVanaf}, havo/vwo ${cat.havoVwo.length}, vmbo ${cat.vmbo.length}`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`vakcodes: ${e.message}`);
    process.exit(1);
  });
}
