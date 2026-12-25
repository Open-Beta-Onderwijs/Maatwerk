// SPDX-License-Identifier: AGPL-3.0-or-later

// The examenprogramma catalogue (M5 decisions 36, 40, 42, 43, 78-82): domeinen, subdomeinen and
// eindtermen per programme, from SLO's dataset "Examenprogramma's" to
// crates/maatwerk-core/assets/eindtermen/programmas.json. The dataset is CC BY 4.0, and so is the
// JSON (THIRD_PARTY_LICENSES.md, "Assets"); this script is AGPL.
//
//   node tools/eindtermen/examenprogramma.mjs                  # downloads the pinned commit
//   node tools/eindtermen/examenprogramma.mjs --data <folder>  # its data/ folder, offline
//
// The offline folder: git clone https://github.com/slonl/curriculum-examenprogramma, check out
// COMMIT. The law text the corrections rest on (BWBR0022061) is at
// https://repository.officiele-overheidspublicaties.nl/bwb/BWBR0022061/manifest.xml. Neither is
// committed here.
//
// What the dataset lacks is in tabel.mjs (vakcodes, soorten, examenjaren), what it has wrong in
// correcties.json. A new release: change COMMIT, RELEASE and SHA256; the script then stops at
// every programme it does not know, every correction whose old value has changed, and every id of
// the shipped file that is gone (schools link to them) and is not confirmed in VERDWENEN.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMEINCODES, EXAMENJAREN, PROGRAMMAS, VERDWENEN, WEGGELATEN } from './tabel.mjs';

const REPO = 'slonl/curriculum-examenprogramma';
const COMMIT = 'a8a6a8fb277ab8ec4685758a469c6dd265ed5189';
const RELEASE = '2026.9';
/** Of each file with LF line endings (a Windows clone has CRLF). */
const SHA256 = {
  examenprogramma: 'dcea0bc01a7b0d16e06bbf76ea21b0c390553352c14a05573d29cfee8dd8f71e',
  domeinen: 'da2861acc9976c64baa76fea5387156a03348df60561f52c8495719c39800332',
  subdomeinen: 'cc4ba9bfd946391688257c71384094dc83332cf19e5d5cf949c39e201b5e1507',
  eindtermen: '55d6f67eb5390bc0157be2f1d6168ccc9bc95ac5a4191eab06a66ef04288f500',
};

const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT = resolve(HERE, '../../crates/maatwerk-core/assets/eindtermen/programmas.json');
const CORRECTIES = join(HERE, 'correcties.json');

/** `controle.omvang`: what was compared with the law (docs/notes/M5.2-catalogue.md, "Method"). */
export const BRON = {
  dataset: "Examenprogramma's",
  maker: 'SLO (Stichting Leerplan Ontwikkeling)',
  url: `https://github.com/${REPO}`,
  commit: COMMIT,
  release: RELEASE,
  licentie: 'CC-BY-4.0',
  licentieUrl: 'https://creativecommons.org/licenses/by/4.0/',
  bewerking:
    'Selected, normalised and corrected for Maatwerk by tools/eindtermen/examenprogramma.mjs; SLO is not involved.',
  controle: {
    regeling: "Regeling examenprogramma's voortgezet onderwijs",
    bwb: 'BWBR0022061',
    versie: '2026-10-01',
    omvang:
      'CE/SE and the lists of domeinen, subdomeinen and exameneenheden of every programme; the eindterm texts in full only of wiskunde and natuurkunde (havo, vwo) and, for vwo, of Nederlands, Engels, Frans, Duits, Latijn, Grieks, scheikunde, biologie, informatica, geschiedenis, aardrijkskunde, economie, maatschappijleer, filosofie, CKV, kunst (algemeen), kunst (beeldende vormgeving) and lichamelijke opvoeding; roughly in the vmbo, and not of the other havo and vwo programmes.',
  },
};

/** SLO's niveau ids (curriculum-basis) for the columns of the vakcode tables. */
export const NIVEAUS = {
  'caf5e806-cdb6-4d62-a5ed-0c3c1ff3e0bb': 'vwo',
  '6dc8e1f2-a929-418f-b4e5-6be1204639da': 'havo',
  '8450c011-f812-4f89-97a9-6b8820baffc5': 'tl',
  '64852857-b601-419f-9cbb-e1335a185303': 'gl',
  '8574855d-0670-42bf-9f73-dc6706278b8b': 'kb',
  '861d98e4-e5ae-4ed7-89f6-f224605f7c97': 'bb',
};

/** The general vmbo preamble, a "domein" in every vmbo programme: no exam content. */
const PREAMBULE = 'PREAMBULE';
/** What stands as an eindterm where the law defines none. */
const GEEN_EINDTERM =
  /^(Bij dit \(sub\)domein is geen wettelijke eindterm gedefinieerd.*|n\.v\.t\.?|niet van toepassing\.?)$/i;

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const last = (prefix) => (prefix ?? '').split('/').at(-1);

/** `Subdomein C3. Gravitatie*` to its code, name and choice mark; no code: `code` is null. */
export function parseTitel(title) {
  const m = clean(title).match(/^(?:sub)?domein ([A-Z]+\d*)(?: ?[:.] ?| )(.+)$/i);
  const rest = m ? m[2] : clean(title);
  const keuze = rest.endsWith('*');
  return { code: m ? m[1] : null, naam: rest.replace(/[*.:]+$/, '').trim(), keuze };
}

/** The code of a domein or subdomein; the title and SLO's prefix must agree. */
function itemCode(item, vmbo) {
  const { code } = parseTitel(item.title);
  if (vmbo) {
    const [, letter, nr] = item.prefix.match(/\/(?:([KV])\/)?(\d+[A-Z]?)$/) ?? [];
    if (!nr) throw new Error(`${item.id}: no code in prefix "${item.prefix}"`);
    return DOMEINCODES[item.prefix] ?? `${letter ?? 'K'}${nr}`;
  }
  const [, fromPrefix] = last(item.prefix).match(/^(?:Domein)?([A-Z]+\d*)$/) ?? [];
  if (!code && !fromPrefix) throw new Error(`${item.id}: no code`);
  if (code && fromPrefix && code !== fromPrefix) {
    throw new Error(`${item.id}: code "${code}" in the title, "${fromPrefix}" in the prefix`);
  }
  return code ?? fromPrefix;
}

/** The number of an eindterm (`16a`), or null where the dataset has none (or a tijdvak code). */
const eindtermCode = (e) => (last(e.prefix).match(/^(\d+[a-z]?)\.?$/) ?? [])[1] ?? null;

/** `ce`/`se` of the dataset: 0 and absent are the same; neither is "unknown". */
const vlag = (x) => ({ ce: x.ce === 1, se: x.se === 1 });
const NAMEN = { ce: 'CE', se: 'SE' };
const toText = (v) =>
  !v || (!v.ce && !v.se)
    ? null
    : ['ce', 'se']
        .filter((k) => v[k])
        .map((k) => NAMEN[k])
        .join('+');
const fromText = (t) => {
  if (!['CE', 'SE', 'CE+SE'].includes(t)) throw new Error(`examen "${t}"`);
  return { ce: t.includes('CE'), se: t.includes('SE') };
};

/** Codes in reading order: K before V, numbers as numbers, `4a` before `4b`. */
const byCode = (a, b) => a.code.localeCompare(b.code, 'en', { numeric: true });
const sortByCode = (items) =>
  items.every((i) => i.code !== null) ? [...items].sort(byCode) : items;

/** Every node of a programme, parents first. */
function* nodes(items) {
  for (const n of items) {
    yield n;
    yield* nodes(n.kinderen);
  }
}

/** One programme of the dataset as a tree of nodes, not yet corrected. */
function readProgramma(p, index, [, id, , soorten]) {
  const get = (i) => {
    const x = index.get(i);
    if (!x) throw new Error(`${p.prefix}: ${i} is not in the dataset`);
    return x;
  };
  const vmbo = id.endsWith('-vmbo');
  const all = (ids) => (ids ?? []).map(get);
  const node = (x, soort, rest) => ({
    id: x.id,
    soort,
    ...rest,
    // Per soort; filled in by `leidExamenAf`.
    examen: Object.fromEntries(soorten.map((s) => [s, vlag(x)])),
  });
  const eindterm = (x) => {
    // A havo or vwo programme has one level; only the vmbo ones differ per eindterm.
    const van = soorten.filter((s) => x.niveau_id.some((n) => NIVEAUS[n] === s));
    return node(x, 'eindterm', {
      code: eindtermCode(x),
      tekst: clean(x.title),
      soorten: soorten.length === 1 ? soorten : van,
      kinderen: [],
    });
  };
  const eindtermen = (ids) =>
    sortByCode(
      all(ids)
        .filter((e) => !GEEN_EINDTERM.test(clean(e.title)))
        .map(eindterm),
    );
  const sub = (x) =>
    node(x, 'subdomein', {
      code: itemCode(x, vmbo),
      ...naamEnKeuze(x),
      soorten,
      kinderen: eindtermen(x.examenprogramma_eindterm_id),
    });
  const naamEnKeuze = (x) => {
    const { naam, keuze } = parseTitel(x.title);
    return { naam, keuze };
  };
  const domeinen = all(p.examenprogramma_domein_id)
    .filter((d) => d.prefix !== PREAMBULE)
    .map((d) =>
      node(d, 'domein', {
        code: itemCode(d, vmbo),
        ...naamEnKeuze(d),
        soorten,
        kinderen: [
          ...sortByCode(all(d.examenprogramma_subdomein_id).map(sub)),
          ...eindtermen(d.examenprogramma_eindterm_id),
        ],
      }),
    );
  return sortByCode(domeinen);
}

/**
 * Makes the levels agree: a domein or subdomein has the soorten and CE/SE of what is in it (the
 * dataset often fills in only one of the levels, or only the first of CE and SE), and an item
 * without CE/SE takes that of its parent.
 */
function leidAf(domeinen) {
  const up = (n) => {
    if (n.kinderen.length === 0) return;
    n.kinderen.forEach(up);
    n.soorten = n.soorten.filter((s) => n.kinderen.some((k) => k.soorten.includes(s)));
    for (const s of n.soorten) {
      const known = n.kinderen.filter((k) => k.soorten.includes(s) && toText(k.examen[s]));
      if (known.length === 0) continue;
      n.examen[s] = {
        ce: known.some((k) => k.examen[s].ce),
        se: known.some((k) => k.examen[s].se),
      };
    }
  };
  const down = (n) => {
    for (const k of n.kinderen) {
      for (const s of k.soorten) {
        if (!toText(k.examen[s])) k.examen[s] = { ...n.examen[s] };
      }
      down(k);
    }
  };
  domeinen.forEach(up);
  domeinen.forEach(down);
}

/** CE/SE as it is written: one value, or per soort where they differ; null is unknown. */
function examenUit(n) {
  const per = Object.fromEntries(n.soorten.map((s) => [s, toText(n.examen[s])]));
  const values = [...new Set(Object.values(per))];
  return values.length === 1 ? values[0] : per;
}

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** An item the dataset lacks, written in a correction as it is in the JSON. */
function nieuw({ id, code, naam, tekst, examen, eindtermen }, soorten, soort) {
  return {
    id,
    soort,
    code,
    ...(tekst ? { tekst } : { naam }),
    soorten,
    examen: Object.fromEntries(soorten.map((s) => [s, fromText(examen)])),
    kinderen: (eindtermen ?? []).map((k) => nieuw(k, soorten, 'eindterm')),
  };
}

/**
 * Applies the corrections of one programme. Each names the item by SLO's id, the field, the old
 * value (`van`, so a correction that a new release makes needless is noticed), the new one
 * (`naar`) and the passage of the law it rests on (`basis`). CE/SE goes down to the items below.
 * Two fields are not of the item itself: `weg` removes it (`van` is its text or name), and
 * `nieuw` adds one the dataset lacks: `naar` is the item, `id` the item it goes into (null: the
 * programme). The ids of added items are made up once and stay.
 */
function corrigeer(domeinen, correcties, soorten) {
  const find = (id) => [...nodes(domeinen)].find((n) => n.id === id);
  // The old CE/SE is compared as derived, before any correction.
  const before = structuredClone(domeinen);
  leidAf(before);
  const old = new Map([...nodes(before)].map((n) => [n.id, examenUit(n)]));
  for (const c of correcties) {
    const where = `correction ${c.programma} ${c.waar}`;
    if (!c.basis) throw new Error(`${where}: no basis`);
    const n = c.veld === 'nieuw' && c.id === null ? { kinderen: domeinen } : find(c.id);
    if (!n) throw new Error(`${where}: ${c.id} is not in the programme`);
    if (c.veld === 'nieuw') {
      if (n.kinderen.some((k) => k.code !== null && k.code === c.naar.code)) {
        throw new Error(`${where}: there is a ${c.naar.code} now`);
      }
      n.kinderen.push(nieuw(c.naar, soorten, c.id === null ? 'domein' : 'subdomein'));
      n.kinderen.sort(byCode);
      continue;
    }
    const van =
      c.veld === 'examen' ? old.get(c.id) : c.veld === 'weg' ? (n.tekst ?? n.naam) : n[c.veld];
    if (!equal(van, c.van)) {
      throw new Error(
        `${where}: ${c.veld} is ${JSON.stringify(van)}, not ${JSON.stringify(c.van)}`,
      );
    }
    if (equal(van, c.naar)) throw new Error(`${where}: changes nothing`);
    if (c.veld === 'examen') {
      const onbekend = Object.keys(typeof c.naar === 'string' ? {} : c.naar).find(
        (s) => !soorten.includes(s),
      );
      if (onbekend) throw new Error(`${where}: soort "${onbekend}"`);
      for (const x of nodes([n])) {
        for (const s of Object.keys(x.examen)) {
          const t = typeof c.naar === 'string' ? c.naar : c.naar[s];
          if (t) x.examen[s] = fromText(t);
        }
      }
    } else if (c.veld === 'weg') {
      const list = [domeinen, ...[...nodes(domeinen)].map((x) => x.kinderen)].find((l) =>
        l.includes(n),
      );
      list.splice(list.indexOf(n), 1);
    } else if (['naam', 'tekst', 'soorten', 'code', 'keuze'].includes(c.veld)) {
      n[c.veld] = c.naar;
    } else {
      throw new Error(`${where}: field "${c.veld}"`);
    }
  }
}

/** The dataset's four files (parsed) to the catalogue object. */
export function bouw(data, { programmas, weggelaten, examenjaren, correcties }) {
  const index = new Map(
    [...data.domeinen, ...data.subdomeinen, ...data.eindtermen].map((x) => [x.id, x]),
  );
  const bySlo = new Map(data.examenprogramma.map((p) => [p.prefix, p]));
  for (const p of data.examenprogramma) {
    if (!programmas.some(([slo]) => slo === p.prefix) && !weggelaten[p.prefix]) {
      throw new Error(`${p.prefix} ("${p.title}") is in neither table of tabel.mjs`);
    }
  }
  for (const c of correcties) {
    if (!programmas.some(([, id]) => id === c.programma)) {
      throw new Error(`correction for unknown programme "${c.programma}"`);
    }
  }
  return programmas.map((row) => {
    const [slo, id, vakcodes, soorten] = row;
    const p = bySlo.get(slo);
    if (!p) throw new Error(`${slo} is not in the dataset`);
    const domeinen = readProgramma(p, index, row);
    corrigeer(
      domeinen,
      correcties.filter((c) => c.programma === id),
      soorten,
    );
    leidAf(domeinen);
    for (const n of nodes(domeinen)) {
      if (n.soorten.length === 0) throw new Error(`${id} ${n.code}: no soorten left`);
    }
    return {
      id,
      naam: clean(p.title).replace(/^Examenprogramma /, ''),
      slo: p.id,
      vakcodes,
      soorten,
      ingang: clean(p.ingangsdatum ?? '') || null,
      vanaf: examenjaren[id]?.vanaf ?? null,
      tm: examenjaren[id]?.tm ?? null,
      domeinen: domeinen.map((d) => uit(d, soorten)),
    };
  });
}

/** A node as it is written; `soorten` only where fewer than those of the programme. */
function uit(n, soorten) {
  const kinderen = (soort) =>
    n.kinderen.filter((k) => k.soort === soort).map((k) => uit(k, soorten));
  const subs = kinderen('subdomein');
  const terms = kinderen('eindterm');
  return {
    id: n.id,
    code: n.code,
    ...(n.soort === 'eindterm' ? { tekst: n.tekst } : { naam: n.naam }),
    ...(n.keuze ? { keuze: true } : {}),
    ...(equal(n.soorten, soorten) ? {} : { soorten: n.soorten }),
    examen: examenUit(n),
    ...(subs.length ? { subdomeinen: subs } : {}),
    ...(terms.length ? { eindtermen: terms } : {}),
  };
}

/** The JSON text: one item per line, for small diffs. */
export function render(catalogus) {
  const LISTS = ['programmas', 'domeinen', 'subdomeinen', 'eindtermen'];
  const item = (x, indent) => {
    const flat = Object.entries(x).filter(([k]) => !LISTS.includes(k));
    const lists = Object.entries(x).filter(([k]) => LISTS.includes(k));
    const head = flat.map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',');
    if (lists.length === 0) return `${indent}{${head}}`;
    const body = lists.map(
      ([k, v]) => `${JSON.stringify(k)}:[\n${v.map((y) => item(y, `${indent} `)).join(',\n')}]`,
    );
    return `${indent}{${head},${body.join(',')}}`;
  };
  return `${item(catalogus, '')}\n`;
}

/**
 * Stops when an id that shipped is gone: the lists of a school point to it. `bevestigd` holds the
 * ids that went on purpose, with the reason.
 */
export function controleerIds(oud, nieuw, bevestigd) {
  const over = new Set(nieuw);
  const weg = oud.filter(
    (id) => !over.has(id) && !(Object.hasOwn(bevestigd, id) && bevestigd[id]?.trim()),
  );
  if (weg.length) {
    throw new Error(
      `${weg.length} ids of the shipped file are gone: ${weg.join(', ')}. Keep them, or confirm each with a reason`,
    );
  }
}

/** Every id of a catalogue as it is written: programmes, domeinen, subdomeinen and eindtermen. */
export function* idsVan({ programmas }) {
  const loop = function* (items) {
    for (const x of items ?? []) {
      yield x.id;
      yield* loop(x.subdomeinen);
      yield* loop(x.eindtermen);
    }
  };
  for (const p of programmas) {
    yield p.id;
    yield* loop(p.domeinen);
  }
}

async function readData(folder) {
  const data = {};
  for (const [name, sha] of Object.entries(SHA256)) {
    let text;
    if (folder) {
      text = readFileSync(join(folder, `${name}.json`), 'utf8');
    } else {
      const url = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/data/${name}.json`;
      const r = await fetch(url, { headers: { 'user-agent': 'eindtermen-tool' } });
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      text = await r.text();
    }
    text = text.replaceAll('\r\n', '\n');
    const got = createHash('sha256').update(text).digest('hex');
    if (got !== sha) throw new Error(`${name}.json is not the pinned version (sha256 ${got})`);
    data[name] = JSON.parse(text);
  }
  return data;
}

async function main(argv) {
  const i = argv.indexOf('--data');
  if (i >= 0 && !argv[i + 1]) throw new Error('--data needs a folder');
  const data = await readData(i >= 0 ? argv[i + 1] : null);
  const programmas = bouw(data, {
    programmas: PROGRAMMAS,
    weggelaten: WEGGELATEN,
    examenjaren: EXAMENJAREN,
    correcties: JSON.parse(readFileSync(CORRECTIES, 'utf8')),
  });
  if (existsSync(OUT)) {
    const oud = JSON.parse(readFileSync(OUT, 'utf8'));
    controleerIds([...idsVan(oud)], [...idsVan({ programmas })], VERDWENEN);
  } else console.log(`no ${OUT} to compare the ids with`);
  const text = render({ bron: BRON, programmas });
  writeFileSync(OUT, text);
  console.log(`${OUT}: ${programmas.length} programmes, ${Math.round(text.length / 1024)} KiB`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`examenprogramma: ${e.message}`);
    process.exit(1);
  });
}
