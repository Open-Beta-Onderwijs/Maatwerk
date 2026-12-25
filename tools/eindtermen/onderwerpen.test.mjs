// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { bouw, leesBron, OUT, render, veranderd } from './onderwerpen.mjs';
import { OUT as PROGRAMMAS_JSON } from './examenprogramma.mjs';

// A made-up vak: domein A with two subdomeinen, domein B without any.
const CATALOGUS = {
  programmas: [
    {
      id: 'verzinkunde-vwo',
      domeinen: [
        {
          id: 'd-a',
          code: 'A',
          subdomeinen: [
            { id: 's-a1', code: 'A1', examen: 'CE' },
            { id: 's-a2', code: 'A2' },
          ],
        },
        { id: 'd-b', code: 'B' },
      ],
    },
  ],
};
const o = (nr, naam, items, meer) => ({ id: `verzinkunde-vwo-${nr}`, naam, items, ...meer });
const bron = (wijzig = () => {}) => {
  const b = {
    syllabi: [2027, 2028],
    verwijderd: { 'verzinkunde-vwo-009': 'too broad' },
    programmas: {
      'verzinkunde-vwo': {
        onderdelen: {
          // Out of order on purpose: the output follows the programme.
          B: { onderwerpen: [o('003', 'Verzinsels', undefined)] },
          A1: {
            items: 4,
            weggelaten: [{ items: [4], reden: 'a skill' }],
            onderwerpen: [o('001', 'Drakenkunde', [2, 1]), o('002', 'Reuzen', [2, 3])],
          },
          A2: { reden: 'no content', onderwerpen: [] },
        },
      },
    },
  };
  wijzig(b.programmas['verzinkunde-vwo'].onderdelen, b);
  return b;
};
const fout = (wijzig, verwacht) => assert.throws(() => bouw(bron(wijzig), CATALOGUS), verwacht);

describe('bouw', () => {
  it('puts the ids of the programme in, in its order', () => {
    const { lijsten, bron: b } = bouw(bron(), CATALOGUS);
    assert.deepEqual(lijsten, [
      {
        programma: 'verzinkunde-vwo',
        onderwerpen: [
          {
            id: 'verzinkunde-vwo-001',
            onder: 's-a1',
            naam: 'Drakenkunde',
            syllabus: ['A1.1', 'A1.2'],
            vanaf: null,
            tm: null,
          },
          {
            id: 'verzinkunde-vwo-002',
            onder: 's-a1',
            naam: 'Reuzen',
            syllabus: ['A1.2', 'A1.3'],
            vanaf: null,
            tm: null,
          },
          {
            id: 'verzinkunde-vwo-003',
            onder: 'd-b',
            naam: 'Verzinsels',
            syllabus: [],
            vanaf: null,
            tm: null,
          },
        ],
      },
    ]);
    assert.deepEqual(b.syllabi, [2027, 2028]);
    assert.match(b.vermelding, /syllabi centraal examen 2027 en 2028 van het College/);
  });

  it('refuses a place that is not in the programme, or is not mentioned', () => {
    fout((d) => (d.A3 = { onderwerpen: [] }), /there is no A3/);
    // Domein A has subdomeinen, so nothing hangs under A itself.
    fout((d) => (d.A = { onderwerpen: [] }), /there is no A /);
    fout((d) => delete d.B, /B: missing/);
    fout((d) => delete d.A2.reden, /A2: "reden"/);
    fout((d) => (d.A1.reden = 'x'), /A1: "reden"/);
    fout((_, b) => (b.programmas = { x: { onderdelen: {} } }), /x is not in programmas\.json/);
  });

  it('wants every syllabus item covered or left out, once', () => {
    fout((d) => (d.A1.items = 5), /item 5 has no onderwerp/);
    fout((d) => (d.A1.items = 3), /no item 4 in the syllabus/);
    fout((d) => (d.A1.weggelaten[0].items = [3, 4]), /item 3 left out and used/);
    fout((d) => delete d.A1.weggelaten[0].reden, /without a reason/);
    fout((d) => (d.B.onderwerpen[0].items = [1]), /no item 1 in the syllabus/);
    // An onderwerp that ended covers nothing, and may point to a number that is gone.
    fout((d) => (d.A1.onderwerpen[1].tm = 2028), /item 3 has no onderwerp/);
    assert.doesNotThrow(() =>
      bouw(
        bron((d) => d.A1.onderwerpen.push(o('004', 'Elfen', [7], { tm: 2027 }))),
        CATALOGUS,
      ),
    );
  });

  it('wants the count of the items in every part of the centraal examen', () => {
    // Without a count the check on covered items would be skipped; 0 says that there are none.
    fout((d) => {
      d.A1 = { onderwerpen: [o('001', 'Drakenkunde')] };
    }, /A1: "items" is missing/);
    assert.doesNotThrow(() =>
      bouw(
        bron((d) => (d.A1 = { items: 0, onderwerpen: [o('001', 'Drakenkunde')] })),
        CATALOGUS,
      ),
    );
  });

  it('refuses a key it does not know, such as a misspelt tm', () => {
    fout((d) => (d.B.onderwerpen[0].t_m = 2028), /unknown key t_m/);
    fout((d) => (d.A1.item = 4), /unknown key item/);
    fout((d) => (d.A1.weggelaten[0].redenen = 'x'), /unknown key redenen/);
    fout((_, b) => (b.programmas['verzinkunde-vwo'].naam = 'x'), /unknown key naam/);
    fout((_, b) => (b.verwijdert = {}), /unknown key verwijdert/);
  });

  it('wants the list of removed ids, each with a reason', () => {
    fout((_, b) => delete b.verwijderd, /"verwijderd" is missing/);
    fout((_, b) => (b.verwijderd['verzinkunde-vwo-009'] = ' '), /009 .*without a reason/);
  });

  it('wants permanent ids: of this list, once, never one that was removed', () => {
    const id = (nr) => (d) => (d.B.onderwerpen[0].id = nr);
    fout(id('verzinkunde-vwo-1'), /is not verzinkunde-vwo-000/);
    fout(id('anders-vwo-003'), /is not verzinkunde-vwo-000/);
    fout(id('verzinkunde-vwo-001'), /used twice/);
    fout(id('verzinkunde-vwo-009'), /removed for good/);
  });

  it('checks the names', () => {
    const naam = (n) => (d) => (d.A1.onderwerpen[0].naam = n);
    fout(naam('X'.repeat(41)), /41 characters/);
    assert.doesNotThrow(() => bouw(bron(naam('É'.repeat(40))), CATALOGUS));
    fout(naam('reuzen'), /capital/);
    fout(naam('Draken '), /loose spaces/);
    fout(naam('Draken.'), /full stop/);
    fout(naam('REUZEN'), /stands twice/);
    // The name of an onderwerp that ended is free again; another subdomein may have it too.
    assert.doesNotThrow(() =>
      bouw(
        bron((d) => {
          d.A1.onderwerpen.push(o('004', 'Reuzen', [], { tm: 2027 }));
          d.B.onderwerpen[0].naam = 'Reuzen';
        }),
        CATALOGUS,
      ),
    );
  });

  it('checks the examenjaren', () => {
    const jaren = (j) => (d) => Object.assign(d.B.onderwerpen[0], j);
    fout(jaren({ vanaf: 2029, tm: 2028 }), /examenjaren 2029 to 2028/);
    fout(jaren({ vanaf: '2029' }), /examenjaren/);
  });
});

describe('veranderd', () => {
  it('names the ids that kept their number but got another name or place', () => {
    const oud = bouw(bron(), CATALOGUS);
    const nieuw = bouw(
      bron((d) => {
        d.A1.onderwerpen[0].naam = 'Draken';
        d.B.onderwerpen.push(o('004', 'Elfen'));
      }),
      CATALOGUS,
    );
    nieuw.lijsten[0].onderwerpen[2].onder = 's-a2';
    assert.deepEqual(veranderd(oud, oud), []);
    assert.deepEqual(veranderd(oud, nieuw), [
      'verzinkunde-vwo-001: "Drakenkunde" is now "Draken"',
      'verzinkunde-vwo-003: "Verzinsels" moved to another part of the programme',
    ]);
  });
});

describe('onderwerpen-bron.json', () => {
  it('is what the shipped file was made from', () => {
    const catalogus = JSON.parse(readFileSync(PROGRAMMAS_JSON, 'utf8'));
    assert.equal(render(bouw(leesBron(), catalogus)), readFileSync(OUT, 'utf8'));
  });
});
