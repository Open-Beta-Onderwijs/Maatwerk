// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OUT, parseRegeling, pickItem, render } from './vakcodes.mjs';

// Small tables in the BWB XML shape (entries by colname, spans by namest/nameend, <al> lines).
const e = (col, text = '', mark = '') =>
  `<entry colname="col${col}">${text ? `<al>${mark ? `<nadruk type="${mark}">${text}</nadruk>` : text}</al>` : ''}</entry>`;
const row = (...cells) =>
  `<row>${cells.map((c, i) => (Array.isArray(c) ? e(i + 1, ...c) : e(i + 1, c))).join('')}</row>`;

const HAVO_VWO = `<table><title>Vakcodetabel havo/vwo</title><tgroup><thead>
  <row><entry colname="col1"/><entry namest="col6" nameend="col8"><al>HAVO</al></entry><entry namest="col9" nameend="col11"><al>VWO</al></entry></row>
  ${row('Wettelijke vaknaam', 'Roepnaam', 'Afk.', 'Code profiel vakken', '', 'Examenjaar vanaf', 'Examenjaar t/m', 'Bezem klas in', 'Examenjaar vanaf', 'Examenjaar t/m', 'Bezemklas in')}
  </thead><tbody>
  ${row(['Algemene vakken', 'vet'], '', '', ['havo', 'vet'], ['vwo', 'vet'])}
  ${row('wiskunde C', 'wiskunde C', 'wisC', '', '1026')}
  ${row('rekentoets 3F', 'rekentoets 3F', 'RT3F', '1121', '1121', '', '2019', 'n.v.t.', '', '2019', 'n.v.t.')}
  ${row('', '')}
  ${row(['vakken waarvoor een individuele licentie van OCW vereist is', 'vet'])}
  ${row('beproeving biologie', 'bepr bio', 'bbio', '1169', '1169', '2027', '', '', '2027')}
  </tbody></tgroup></table>`;

const VMBO = `<table><title>Vakcodetabel vmbo</title><tgroup><thead>
  ${row('Wettelijke vaknaam', 'Roepnaam', 'Afk.', 'BB', 'KB', 'GL', 'TL', 'Examenjaar vanaf', 'Examenjaar t/m', 'Bezemklas in')}
  ${row('', '', '', 'Vakcode', 'Vakcode', 'Vakcode', 'Vakcode')}
  </thead><tbody>
  ${row(['Algemene vakken', 'vet'])}
  ${row('wiskunde', 'wiskunde', 'wi', '0153', '0153', '0153', '0153', '', '2028', '2029')}
  ${row('beroepsgerichte vakken vmbo')}
  ${row(['beroepsgericht keuzevak produceren, installeren en energie', 'cur'])}
  ${row('edelmetaal bewerken', 'edelmetaal bewerken', 'edel', '', '1337', '1337', '', '2023')}
  ${row('edelmetaal bewerken', 'edelmetaal bewerken', 'edel', '1337', '', '', '', '2026')}
  </tbody></tgroup></table>`;

const regeling = (tables) =>
  `<toestand><bijlage label="Bijlage V" inwerking="2024-09-21"></bijlage>` +
  `<bijlage bwb-ng-variabel-deel="/BijlageVI" inwerking="2026-10-22" label="Bijlage VI">${tables}</bijlage>` +
  `<bijlage label="Bijlage VIIa"></bijlage></toestand>`;

test('vakcodes: both tables, headings to groep and kop, years per soort', () => {
  const cat = parseRegeling(regeling(HAVO_VWO + VMBO), { xmlUrl: 'x' });
  assert.equal(cat.bron.geldigVanaf, '2026-10-22');
  assert.equal(cat.bron.url, 'https://wetten.overheid.nl/BWBR0048579/2026-10-22#BijlageVI');
  assert.deepEqual(
    cat.havoVwo.map((v) => [v.code, v.groep, v.beproeving, Object.keys(v.soorten)]),
    [
      ['1026', 'algemeen', false, ['vwo']],
      ['1121', 'algemeen', false, ['havo', 'vwo']],
      ['1169', 'ocwLicentie', true, ['havo', 'vwo']],
    ],
  );
  // "n.v.t." in the bezemklas column is no year.
  assert.deepEqual(cat.havoVwo[1].soorten.vwo, { vanaf: null, tm: 2019, bezemklas: null });
  assert.deepEqual(cat.vmbo[0].soorten.tl, { vanaf: null, tm: 2028, bezemklas: 2029 });
  // Two rows of one vak are merged in column order.
  const edel = cat.vmbo[1];
  assert.equal(cat.vmbo.length, 2);
  assert.equal(edel.groep, 'beroepsgericht');
  assert.equal(edel.kop, 'beroepsgericht keuzevak produceren, installeren en energie');
  assert.deepEqual(Object.keys(edel.soorten), ['bb', 'kb', 'gl']);
  assert.equal(edel.soorten.bb.vanaf, 2026);
  assert.equal(edel.soorten.kb.vanaf, 2023);
});

test('vakcodes: an unknown layout is refused', () => {
  const header = HAVO_VWO.replace('Roepnaam', 'Naam');
  assert.throws(() => parseRegeling(regeling(header + VMBO), { xmlUrl: 'x' }), /header changed/);
  const heading = VMBO.replace('beroepsgerichte vakken vmbo', 'nieuwe vakken');
  assert.throws(() => parseRegeling(regeling(HAVO_VWO + heading), { xmlUrl: 'x' }), /heading/);
  const codes = HAVO_VWO.replace("'1121', '1121'", "'1121', '1122'").replace(
    '<entry colname="col5"><al>1121</al>',
    '<entry colname="col5"><al>1122</al>',
  );
  assert.throws(() => parseRegeling(regeling(codes + VMBO), { xmlUrl: 'x' }), /one 4-digit code/);
  assert.throws(() => parseRegeling(regeling(HAVO_VWO), { xmlUrl: 'x' }), /no table for vmbo/);
});

test('vakcodes: the manifest item in force on a date', () => {
  const m = `<work _latestItem="2026-10-22_0/xml/B_2026-10-22_0.xml">
    <expression label="2025-08-28_0"><datum_inwerkingtreding>2025-08-28</datum_inwerkingtreding><einddatum>2026-07-31</einddatum><item label="B_2025-08-28_0.xml" /></expression>
    <expression label="2026-10-22_0"><datum_inwerkingtreding>2026-10-22</datum_inwerkingtreding><item label="B_2026-10-22_0.xml" /></expression>
  </work>`;
  assert.equal(pickItem(m, null), '2026-10-22_0/xml/B_2026-10-22_0.xml');
  assert.equal(pickItem(m, '2026-01-01'), '2025-08-28_0/xml/B_2025-08-28_0.xml');
  assert.throws(() => pickItem(m, '2026-09-01'), /no version in force/);
});

test('vakcodes: the shipped JSON is what render writes', () => {
  const text = readFileSync(OUT, 'utf8');
  const cat = JSON.parse(text);
  assert.equal(render(cat), text);
  assert.ok(cat.havoVwo.length > 50 && cat.vmbo.length > 50);
});
