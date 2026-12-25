// SPDX-License-Identifier: AGPL-3.0-or-later

// The rules of tools/eindtermen/examenprogramma.mjs on a hand-written fixture (made-up
// programmes, no text of the dataset), and the tables against the vakcode table.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  NIVEAUS,
  OUT,
  bouw,
  controleerIds,
  idsVan,
  parseTitel,
  render,
} from './examenprogramma.mjs';
import { EXAMENJAREN, PROGRAMMAS } from './tabel.mjs';

const niveau = (...soorten) =>
  soorten.map((s) => Object.entries(NIVEAUS).find(([, naam]) => naam === s)[0]);

const eindterm = (id, prefix, title, soorten, rest = {}) => ({
  id,
  prefix,
  title,
  niveau_id: niveau(...soorten),
  ...rest,
});

/** One havo programme with subdomeinen and one vmbo programme with levels per eindterm. */
function fixture() {
  return {
    examenprogramma: [
      {
        id: 'p-havo',
        prefix: 'XX/havo',
        title: 'Examenprogramma verzinkunde havo',
        ingangsdatum: 'Vanaf CE 2020',
        examenprogramma_domein_id: ['h-b', 'h-a'],
      },
      {
        id: 'p-vmbo',
        prefix: 'XX/vmbo',
        title: 'Examenprogramma verzinkunde vmbo',
        examenprogramma_domein_id: ['v-pre', 'v-v1', 'v-k10', 'v-k2'],
      },
    ],
    domeinen: [
      { id: 'h-a', prefix: 'XX/havo/A', title: 'Domein A: Vaardigheden', ce: 1, se: 1 },
      {
        id: 'h-b',
        prefix: 'XX/havo/B',
        title: 'Domein B. Verzinsels*',
        examenprogramma_subdomein_id: ['h-b2', 'h-b1'],
      },
      { id: 'v-pre', prefix: 'PREAMBULE', title: 'Preambule' },
      {
        id: 'v-k2',
        prefix: 'XX/vmbo/K/2',
        title: 'Basis',
        examenprogramma_eindterm_id: ['e-2b', 'e-2a'],
      },
      { id: 'v-k10', prefix: 'XX/vmbo/K/10', title: 'Tien', se: 1 },
      {
        id: 'v-v1',
        prefix: 'XX/vmbo/V/1',
        title: 'Verrijking',
        ce: 1,
        examenprogramma_eindterm_id: ['e-3'],
      },
    ],
    subdomeinen: [
      {
        id: 'h-b1',
        prefix: 'XX/havo/B/B1',
        title: 'Subdomein B1: Een  dubbele spatie',
        examenprogramma_eindterm_id: ['e-10', 'e-9'],
      },
      {
        id: 'h-b2',
        prefix: 'XX/havo/B/B2',
        title: 'Subdomein B2: Leeg',
        se: 1,
        examenprogramma_eindterm_id: ['e-geen'],
      },
    ],
    eindtermen: [
      eindterm('e-9', 'XX/havo/9', 'De kandidaat kan negen.', ['havo'], { ce: 1, se: 0 }),
      eindterm('e-10', 'XX/havo/10', 'De kandidaat kan tien.', ['havo'], { ce: 1 }),
      eindterm('e-geen', '', 'Bij dit (sub)domein is geen wettelijke eindterm gedefinieerd.', [
        'havo',
      ]),
      eindterm('e-2a', 'XX/vmbo/2a', 'Voor bb.', ['bb'], { se: 1 }),
      eindterm('e-2b', 'XX/vmbo/2b', 'Voor kb, gl en tl.', ['kb', 'gl', 'tl'], { ce: 1 }),
      eindterm('e-3', 'XX/vmbo/3', 'Voor gl en tl.', ['gl', 'tl']),
    ],
  };
}

const TABEL = {
  programmas: [
    ['XX/havo', 'verzinkunde-havo', ['9001'], ['havo']],
    ['XX/vmbo', 'verzinkunde-vmbo', ['9002'], ['bb', 'kb', 'gl', 'tl']],
  ],
  weggelaten: {},
  examenjaren: { 'verzinkunde-vmbo': { tm: 2029 } },
  correcties: [],
};
const metCorrectie = (c) =>
  bouw(fixture(), {
    ...TABEL,
    correcties: [{ programma: 'verzinkunde-havo', waar: 'test', basis: 'the law', ...c }],
  })[0];

describe('parseTitel', () => {
  it('reads code, name and choice mark', () => {
    assert.deepEqual(parseTitel('Subdomein C3. Gravitatie*'), {
      code: 'C3',
      naam: 'Gravitatie',
      keuze: true,
    });
    assert.equal(parseTitel('Subdomein E2:Begrippen').code, 'E2');
    assert.equal(parseTitel('Leervaardigheden').code, null);
  });
});

describe('bouw', () => {
  const [havo, vmbo] = bouw(fixture(), TABEL);

  it('takes ids and examenjaren from the tables', () => {
    assert.partialDeepStrictEqual(havo, {
      id: 'verzinkunde-havo',
      naam: 'verzinkunde havo',
      slo: 'p-havo',
      vakcodes: ['9001'],
      ingang: 'Vanaf CE 2020',
      vanaf: null,
      tm: null,
    });
    assert.partialDeepStrictEqual(vmbo, { ingang: null, vanaf: null, tm: 2029 });
  });

  it('sorts by code, with numbers as numbers', () => {
    assert.deepEqual(
      havo.domeinen.map((d) => d.code),
      ['A', 'B'],
    );
    assert.deepEqual(
      havo.domeinen[1].subdomeinen[0].eindtermen.map((e) => e.code),
      ['9', '10'],
    );
    assert.deepEqual(
      vmbo.domeinen.map((d) => d.code),
      ['K2', 'K10', 'V1'],
    );
  });

  it('drops the preamble and the placeholder for "no eindterm"', () => {
    assert.equal(
      vmbo.domeinen.some((d) => d.id === 'v-pre'),
      false,
    );
    assert.deepEqual(havo.domeinen[1].subdomeinen[1], {
      id: 'h-b2',
      code: 'B2',
      naam: 'Leeg',
      examen: 'SE',
    });
  });

  it('drops "n.v.t." and "niet van toepassing", but not a text that has the words', () => {
    const data = fixture();
    data.eindtermen[0].title = 'N.v.t.';
    data.eindtermen[1].title = 'Niet van toepassing';
    data.eindtermen[3].title = 'De kandidaat kan zeggen wat niet van toepassing is.';
    const [h, v] = bouw(data, TABEL);
    assert.equal(h.domeinen[1].subdomeinen[0].eindtermen, undefined);
    assert.equal(v.domeinen[0].eindtermen.length, 2);
  });

  it('derives CE/SE upward from the parts and downward where a part has none', () => {
    const b = havo.domeinen[1];
    assert.partialDeepStrictEqual(b, { naam: 'Verzinsels', keuze: true, examen: 'CE+SE' });
    assert.partialDeepStrictEqual(b.subdomeinen[0], { naam: 'Een dubbele spatie', examen: 'CE' });
    assert.equal(vmbo.domeinen[2].eindtermen[0].examen, 'CE');
  });

  it('writes soorten and CE/SE per soort only where they differ', () => {
    const [k2, k10, v1] = vmbo.domeinen;
    assert.equal(k2.soorten, undefined);
    assert.deepEqual(k2.examen, { bb: 'SE', kb: 'CE', gl: 'CE', tl: 'CE' });
    assert.deepEqual(
      k2.eindtermen.map((e) => e.soorten),
      [['bb'], ['kb', 'gl', 'tl']],
    );
    assert.equal(k10.examen, 'SE');
    assert.deepEqual(v1.soorten, ['gl', 'tl']);
  });

  it('leaves unknown CE/SE null', () => {
    const data = fixture();
    delete data.domeinen[0].ce;
    delete data.domeinen[0].se;
    assert.equal(bouw(data, TABEL)[0].domeinen[0].examen, null);
  });

  it('stops at a programme in no table, unless it is left out with a reason', () => {
    const data = fixture();
    data.examenprogramma.push({ id: 'p-x', prefix: 'YY/vwo', title: 'Nieuw vak' });
    assert.throws(() => bouw(data, TABEL), /YY\/vwo/);
    assert.equal(bouw(data, { ...TABEL, weggelaten: { 'YY/vwo': 'reason' } }).length, 2);
  });
});

describe('corrections', () => {
  it('sets CE/SE on the item and everything in it', () => {
    const p = metCorrectie({ id: 'h-b', veld: 'examen', van: 'CE+SE', naar: 'SE' });
    const b = p.domeinen[1];
    assert.deepEqual(
      [b.examen, b.subdomeinen[0].examen, b.subdomeinen[0].eindtermen[0].examen],
      ['SE', 'SE', 'SE'],
    );
  });

  it('changes a text', () => {
    const p = metCorrectie({
      id: 'e-9',
      veld: 'tekst',
      van: 'De kandidaat kan negen.',
      naar: 'De kandidaat kan 9.',
    });
    assert.equal(p.domeinen[1].subdomeinen[0].eindtermen[0].tekst, 'De kandidaat kan 9.');
  });

  it('marks a choice', () => {
    const p = metCorrectie({ id: 'h-a', veld: 'keuze', van: false, naar: true });
    assert.equal(p.domeinen[0].keuze, true);
  });

  it('removes an item and adds one', () => {
    const weg = metCorrectie({ id: 'h-b2', veld: 'weg', van: 'Leeg', naar: null });
    assert.deepEqual(
      weg.domeinen[1].subdomeinen.map((s) => s.code),
      ['B1'],
    );
    const naar = {
      id: 'eigen',
      code: 'C',
      naam: 'Erbij',
      examen: 'SE',
      eindtermen: [{ id: 'eigen-11', code: '11', tekst: 'De kandidaat kan elf.', examen: 'SE' }],
    };
    const erbij = metCorrectie({ id: null, veld: 'nieuw', van: null, naar });
    assert.deepEqual(erbij.domeinen[2], naar);
    const sub = metCorrectie({
      id: 'h-b',
      veld: 'nieuw',
      van: null,
      naar: { ...naar, code: 'B3' },
    });
    assert.deepEqual(
      sub.domeinen[1].subdomeinen.map((s) => s.code),
      ['B1', 'B2', 'B3'],
    );
  });

  it('stops when the old value is not there any more, or the item is there now', () => {
    assert.throws(
      () => metCorrectie({ id: 'e-9', veld: 'tekst', van: 'Iets anders.', naar: 'x' }),
      /tekst is/,
    );
    assert.throws(
      () => metCorrectie({ id: 'weg', veld: 'naam', van: 'a', naar: 'b' }),
      /not in the programme/,
    );
    assert.throws(
      () => metCorrectie({ id: null, veld: 'nieuw', van: null, naar: { code: 'A' } }),
      /there is a A now/,
    );
    assert.throws(
      () => metCorrectie({ id: 'e-9', veld: 'code', van: '9', naar: '8', basis: '' }),
      /no basis/,
    );
  });

  it('stops when it would change nothing, or names an unknown soort', () => {
    const examen = { id: 'h-b', veld: 'examen', van: 'CE+SE' };
    assert.throws(() => metCorrectie({ ...examen, naar: 'CE+SE' }), /changes nothing/);
    assert.throws(() => metCorrectie({ ...examen, naar: { hav: 'SE' } }), /soort "hav"/);
  });
});

describe('render', () => {
  it('writes one item per line, the same every time', () => {
    const catalogus = { bron: { release: 'x' }, programmas: bouw(fixture(), TABEL) };
    const text = render(catalogus);
    assert.deepEqual(JSON.parse(text), catalogus);
    assert.equal(text, render({ ...catalogus, programmas: bouw(fixture(), TABEL) }));
    assert.equal(text.split('\n').filter((l) => l.includes('"e-9"')).length, 1);
  });
});

describe('the shipped file', () => {
  const { programmas } = JSON.parse(readFileSync(OUT, 'utf8'));
  const all = (n) => [
    n,
    ...[...(n.domeinen ?? []), ...(n.subdomeinen ?? []), ...(n.eindtermen ?? [])].flatMap(all),
  ];
  const items = programmas.flatMap(all);

  it('has every id once', () => {
    const seen = new Set();
    assert.deepEqual(
      items.map((n) => n.id).filter((id) => seen.has(id) || !seen.add(id)),
      [],
    );
  });

  it('has no eindterm that is only a remark (review M5.2 M2)', () => {
    const remark = /^(n\.v\.t|niet van toepassing|bij dit \(sub\)domein|indien het bevoegd gezag)/i;
    assert.deepEqual(
      items.filter((n) => remark.test(n.tekst ?? '')).map((n) => n.id),
      [],
    );
  });

  it('has the text of the law in the 18 vwo programmes compared in M5.3 (M5 decision 88)', () => {
    const teksten = (id, sub, code) =>
      all(programmas.find((p) => p.id === id))
        .filter((n) => n.code === sub)
        .flatMap((n) => n.eindtermen)
        .filter((e) => e.code.replace(/[a-z]$/, '') === code)
        .map((e) => e.tekst);

    // The havo has three kunstdisciplines, the vwo four.
    const aantal = (id) => teksten(id, 'B', '4').map((t) => t.match(/tenminste (\w+)/)[1]);
    assert.deepEqual(aantal('ckv-vwo'), Array(11).fill('vier'));
    assert.deepEqual(aantal('ckv-havo'), Array(11).fill('drie'));

    assert.deepEqual(teksten('kunst-algemeen-vwo', 'B2', '4'), []);
    assert.equal(teksten('kunst-algemeen-vwo', 'B3', '4').length, 1);
    assert.match(teksten('filosofie-vwo', 'E1', '12')[0], /wetenschapsfilosofie herkennen/);
    assert.match(teksten('geschiedenis-vwo', 'C', '9')[0], /hand van vijf \(voor het profiel/);
    assert.match(teksten('latijn-vwo', 'A1', '1')[1], /letterkundig en\/of cultuurhistorisch/);
    assert.match(teksten('grieks-vwo', 'A1', '1')[1], /letterkundig en cultuurhistorisch/);
    for (const t of teksten('nederlands-vwo', 'D', '6')) assert.match(t, /kan een betoog/);
    assert.equal(teksten('aardrijkskunde-vwo', 'C1', '5')[0].split('uniek natuurlijk').length, 2);
    assert.equal(teksten('economie-vwo', 'I', '9').length, 1);
  });

  it('has the keuzethemas of informatica as a choice, and no other domein of it', () => {
    for (const id of ['informatica-havo', 'informatica-vwo']) {
      const { domeinen } = programmas.find((p) => p.id === id);
      assert.deepEqual(
        domeinen.filter((d) => d.keuze).map((d) => d.code),
        [...'GHIJKLMNOPQR'],
      );
    }
  });

  it('has no eindterm twice in one domein (M5 decision 94)', () => {
    const twice = [];
    for (const p of programmas) {
      for (const d of p.domeinen) {
        const seen = new Set();
        for (const n of all(d).filter((x) => x.tekst)) {
          for (const s of n.soorten ?? p.soorten) {
            const key = `${s} ${n.code} ${n.tekst}`;
            if (seen.has(key)) twice.push(`${p.id} ${d.code} ${n.code}`);
            seen.add(key);
          }
        }
      }
    }
    assert.deepEqual(twice, []);
  });

  it('has none of the typing errors corrected in M5.3', () => {
    const fout =
      /kandiaat|kanidaat|kanditaat|Lederland|kan kan|hoofd gedachte|kernconepten|natuurweten$|\bme behulp|"$|\)persoonlijke/;
    assert.deepEqual(
      items.filter((n) => fout.test(n.tekst ?? '')).map((n) => n.id),
      [],
    );
  });
});

describe('the tables', () => {
  const vakcodes = JSON.parse(
    readFileSync(
      new URL('../../crates/maatwerk-core/assets/vakcodes/bijlage-vi.json', import.meta.url),
      'utf8',
    ),
  );

  it('name every programme once', () => {
    for (const i of [0, 1]) {
      assert.equal(new Set(PROGRAMMAS.map((r) => r[i])).size, PROGRAMMAS.length);
    }
  });

  it('are what the shipped file holds', () => {
    const { programmas } = JSON.parse(readFileSync(OUT, 'utf8'));
    assert.deepEqual(
      programmas.map((p) => [p.id, p.vakcodes, p.soorten, p.vanaf, p.tm]),
      PROGRAMMAS.map(([, id, codes, soorten]) => [
        id,
        codes,
        soorten,
        EXAMENJAREN[id]?.vanaf ?? null,
        EXAMENJAREN[id]?.tm ?? null,
      ]),
    );
  });

  it('use vakcodes and examenjaren of Bijlage VI', () => {
    const missing = [];
    for (const [, id, codes, soorten] of PROGRAMMAS) {
      const tabel = id.endsWith('-vmbo') ? vakcodes.vmbo : vakcodes.havoVwo;
      for (const code of codes) {
        const vak = tabel.find((v) => v.code === code);
        for (const s of soorten) {
          const jaren = vak?.soorten[s];
          if (!jaren) {
            missing.push(`${id} ${code} ${s}`);
            continue;
          }
          // The last examenjaar is that of the bezemklas, where there is one.
          assert.deepEqual(
            [id, jaren.vanaf, jaren.bezemklas ?? jaren.tm],
            [id, EXAMENJAREN[id]?.vanaf ?? null, EXAMENJAREN[id]?.tm ?? null],
          );
        }
      }
    }
    // The regeling gives Fries for all leerwegen, Bijlage VI only for gl and tl.
    assert.deepEqual(missing, ['fries-vmbo 1017 bb', 'fries-vmbo 1017 kb']);
  });
});

describe('controleerIds', () => {
  const catalogus = { programmas: bouw(fixture(), TABEL) };
  const ids = [...idsVan(catalogus)];

  it('sees the ids of every level', () => {
    for (const id of ['verzinkunde-havo', 'h-b', 'h-b1', 'e-9']) assert.ok(ids.includes(id), id);
  });

  it('stops when an id of the shipped file is gone, unless it is confirmed', () => {
    const nieuw = ids.filter((id) => id !== 'e-9');
    assert.throws(() => controleerIds(ids, nieuw, {}), /1 ids .* gone: e-9\./);
    assert.doesNotThrow(() => controleerIds(ids, nieuw, { 'e-9': 'a duplicate' }));
    assert.throws(() => controleerIds(ids, nieuw, { 'e-9': ' ' }), /gone: e-9\./);
    assert.doesNotThrow(() => controleerIds(ids, [...ids, 'e-new'], {}));
  });
});
