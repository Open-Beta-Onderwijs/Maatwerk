// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buitenLijst, gelijkenis, items, rapport, vergelijk } from './verschil.mjs';

// Made-up syllabi: nothing here comes from a real one.
const syllabus = (jaar, a1, b) => `SYLLABUS VERZINKUNDE
Inhoud
Domein A Vaardigheden      5
Bijlage 1 Programma        9
Domein A: Toverkunst
Sub domein A1 Draken
De kandidaat kan 3 draken onderscheiden.
${a1}
verzinkunde vwo | syllabus centraal examen ${jaar}
Versie 2, juli ${jaar - 2}
Pagina 5 van 9
Domein B. Reuzen
${b}
Bijlage 1 Programma
Subdomein A1 Draken
1 dit telt niet mee
`;
const OUD = syllabus(
  2027,
  `1 een groene draak herkennen aan zijn vleugels en staart;
2. de vlam van een draak meten in
12 stappen van een voet;
3 een drakenei uitbroeden in warm zand bij volle maan.`,
  `1. de voetstap van een reus volgen door nat gras;
2. met een reus praten over het weer en de oogst.`,
);
const NIEUW = syllabus(
  2028,
  `1 een groene draak herkennen aan zijn vleugels en staart;
2. de vlam van een draak meten in
14 stappen van een voet;
3 een zwaard smeden bij de put.`,
  `1. met een reus praten over het weer en de oogst;
2. de voetstap van een reus volgen door nat gras;
3. een reus wegen op de grote weegschaal van de molen.`,
);

describe('items', () => {
  it('reads the numbered items of the specifications only', () => {
    const uit = items(OUD);
    assert.deepEqual([...uit.keys()], ['A1.1', 'A1.2', 'A1.3', 'B.1', 'B.2']);
    // A line that starts with another number belongs to the item.
    assert.equal(uit.get('A1.2'), 'de vlam van een draak meten in 12 stappen van een voet;');
    assert.equal(uit.get('A1.3'), 'een drakenei uitbroeden in warm zand bij volle maan.');
  });

  it('refuses a text without domein A', () => {
    assert.throws(() => items('Zomaar een tekst'), /no heading of domein A/);
  });
});

describe('vergelijk', () => {
  const v = vergelijk(items(OUD), items(NIEUW));

  it('sorts the items by what happened to them', () => {
    assert.equal(v.gelijk, 1);
    assert.deepEqual(
      v.gewijzigd.map((p) => p.nieuw),
      ['A1.2'],
    );
    assert.deepEqual(v.verplaatst.map((p) => `${p.oud}>${p.nieuw}`).sort(), ['B.1>B.2', 'B.2>B.1']);
    assert.deepEqual(v.vervallen, ['A1.3']);
    assert.deepEqual(v.nieuw, ['A1.3', 'B.3']);
    assert.deepEqual(v.onzeker, []);
  });

  it('calls a half-rewritten item unsure', () => {
    const een = (t) => new Map([['A1.1', t]]);
    const { onzeker } = vergelijk(
      een('een draak temmen met muziek en koek'),
      een('een draak temmen met geduld, water en brood'),
    );
    assert.equal(onzeker.length, 1);
    assert.equal(gelijkenis('Een draak;', 'een draak.'), 1);
  });

  it('does not call an item the same when a sign or the order of the words changed', () => {
    const een = (t) => new Map([['A1.1', t]]);
    const tekens = (a, b) => {
      const w = vergelijk(een(a), een(b));
      return [w.gelijk, w.tekens.map((p) => p.nieuw)];
    };
    assert.deepEqual(tekens('draken met a < b;', 'draken met a > b;'), [0, ['A1.1']]);
    assert.deepEqual(tekens('de reus ziet de elf', 'de elf ziet de reus'), [0, ['A1.1']]);
    // Spaces, capitals and the end of a line in a list do not count.
    assert.deepEqual(tekens('Draken met a<b;', 'draken  met a < b.'), [1, []]);
    const w = vergelijk(een('a < b'), een('a > b'));
    assert.match(rapport(w, null, null), /Alleen tekens of volgorde.*: 1\n {2}A1\.1/);
  });

  it('says where the text and the list do not have the same items', () => {
    const lijst = { onderdelen: { A1: { items: 4 }, A2: { reden: 'x' }, B: { items: 2 } } };
    assert.deepEqual(buitenLijst(lijst, items(NIEUW)), { mist: ['A1.4'], extra: ['B.3'] });
  });

  it('names the onderwerpen that are touched, and no item text unless asked', () => {
    const lijst = {
      onderdelen: {
        A1: { onderwerpen: [{ id: 'v-001', naam: 'Drakeneieren', items: [3] }] },
      },
    };
    const kaal = rapport(v, lijst, null);
    assert.match(kaal, /Vervallen.*: 1\n {2}A1\.3: Drakeneieren \(v-001\)/);
    assert.match(kaal, /A1\.2 \(\d\d%\): geen onderwerp/);
    assert.doesNotMatch(kaal, /zand|voetstap/);
    assert.match(rapport(v, lijst, { oud: items(OUD), nieuw: items(NIEUW) }), /volle maan/);
  });
});
