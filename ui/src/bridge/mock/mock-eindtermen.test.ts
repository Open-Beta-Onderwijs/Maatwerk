// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock's eindtermen are the core's: both run the steps of `tests/eindtermen/stappen.json` and
// must give `uitkomst.json`, which the core writes (`the_steps_shared_with_the_mock` in
// `eindtermen/wijzig/tests.rs`). Then the writes: rights, `minAppVersion` and the edit lock.

import { describe, expect, it } from 'vitest';
import stappen from '../../../../tests/eindtermen/stappen.json';
import uitkomst from '../../../../tests/eindtermen/uitkomst.json';
import type { EindtermenActie, EindtermenVraag } from '../../domain/eindtermen';
import { useTestSchool } from '../../../tests/test-school';
import type { Json } from '../api';
import { MockApi } from './mock-api';

interface Stap {
  soort: 'catalogus' | 'lijst' | 'leerlijn' | 'gebruik' | 'namen' | 'wijzig';
  vraag: EindtermenVraag;
  programma: string | null;
  actie: EindtermenActie;
  opdrachten: string[];
}
type Obj = Record<string, unknown>;

const users = {
  'gebruikers/admin.json': { id: 'admin', actief: true, isAdmin: true, vakken: [] },
  'gebruikers/gebr-w.json': { id: 'gebr-w', actief: true, isAdmin: false, vakken: ['wi'] },
};

async function rig(user = 'admin', role = 'beheer', change: Obj = {}): Promise<MockApi> {
  useTestSchool();
  const files = Object.entries({ ...stappen.files, ...users, ...change });
  const mock = new MockApi({
    files: Object.fromEntries(files.map(([p, v]) => [p, { text: JSON.stringify(v) }])),
    dirs: ['2025-2026', '2026-2027'],
  });
  await mock.setFirstPin(user, '12345', role);
  return mock;
}

/** New ids as `$ow-1`, `$dom-1`, … in the order they appear, as the core's test. */
class NewIds {
  private names = new Map<string, string>();
  learn(data: unknown): void {
    const { domeinen, onderwerpen, hoofdstukken } = (data ?? {}) as Partial<
      Record<string, { id: string; subdomeinen?: { id: string }[] }[]>
    >;
    const all = [
      ...(domeinen ?? []).flatMap((d) => [d, ...(d.subdomeinen ?? [])]),
      ...(onderwerpen ?? []),
      ...(hoofdstukken ?? []),
    ];
    for (const { id } of all) {
      const prefix = /^([a-z]+)-[0-9a-z]{8}-[0-9a-z]{6}$/.exec(id)?.[1];
      if (!prefix || this.names.has(id)) continue;
      const n = [...this.names.values()].filter((x) => x.startsWith(`$${prefix}-`)).length + 1;
      this.names.set(id, `$${prefix}-${n}`);
    }
  }
  hide(v: unknown): unknown {
    let text = JSON.stringify(v);
    for (const [real, name] of this.names) text = text.replaceAll(real, name);
    return JSON.parse(text) as unknown;
  }
  fill<T>(v: T): T {
    let text = JSON.stringify(v);
    for (const [real, name] of this.names) text = text.replaceAll(`"${name}"`, `"${real}"`);
    return JSON.parse(text) as T;
  }
}

/** Without what differs per run; of the catalogue only which items there are. */
function plain(v: unknown): unknown {
  const out = structuredClone(v) as Obj;
  const programmas = out.programmas as Record<string, unknown[] | number>[] | undefined;
  for (const p of programmas ?? []) {
    const first = (list: unknown) => (list as unknown[])[0] ?? null;
    p.eerste = [first(p.domeinen), first(p.suggesties)]; // whole, for its fields
    p.domeinen = (p.domeinen as { id: string }[]).map((d) => d.id);
    p.suggesties = (p.suggesties as unknown[]).length;
  }
  const stand = (out.stand ?? out) as Obj;
  if ('hash' in stand) stand.hash = typeof stand.hash === 'string';
  if (stand.data) delete (stand.data as Obj)._meta;
  return out;
}

const run = (m: MockApi, s: Stap): Promise<unknown> => {
  switch (s.soort) {
    case 'catalogus':
      return m.eindtermenCatalogus(s.vraag);
    case 'lijst':
      return m.eindtermenLijst(s.vraag);
    case 'leerlijn':
      return m.leerlijnLijst(s.vraag, s.programma);
    case 'gebruik':
      return m.eindtermenGebruik(s.vraag);
    case 'namen':
      return m.onderwerpNamen(s.opdrachten);
    case 'wijzig':
      return m.eindtermenWijzig(s.vraag, s.actie);
  }
};

it('gives what the core gives, step by step', async () => {
  const mock = await rig();
  const ids = new NewIds();
  expect(stappen.stappen).toHaveLength(uitkomst.length);
  for (const [i, raw] of stappen.stappen.entries()) {
    const step = ids.fill(raw as unknown as Stap);
    const got = await run(mock, step).then(
      (v) => {
        ids.learn((((v as Obj).stand ?? v) as Obj).data);
        return ids.hide(plain(v));
      },
      (e: unknown) => ({ fout: (e as Error).message }),
    );
    expect(got, `step ${i}: ${JSON.stringify(raw)}`).toEqual(uitkomst[i]);
  }
});

const B: EindtermenVraag = { vak: '1025', schoolsoort: 'Vwo', schooljaar: '2026-2027' };
const REL = 'eindtermen/1025_vwo.json';
const read = (m: MockApi, rel: string) => JSON.parse(m.peek(rel)!) as Obj;

describe('writes', () => {
  it('raise minAppVersion for a list, a linked question and a linked opdracht only', async () => {
    const min = (m: MockApi) => read(m, 'school.json').minAppVersion;
    const exam = '2026-2027/exams/t1.json';
    const opdracht = 'opdrachten/opdracht_1/opdracht.json';
    const { onderwerpen, ...plainOpdracht } = stappen.files[opdracht];
    const plainExam = { ...stappen.files[exam], questions: [] };
    const put = (m: MockApi, rel: string, v: unknown) => m.writeJson(rel, v as Json);
    const linked: [string, unknown][] = [
      [REL, stappen.files[REL]],
      [exam, stappen.files[exam]],
      [opdracht, { ...plainOpdracht, onderwerpen }],
      [exam, { ...plainExam, questions: [{ id: 'q1', section: 'XI', number: 1 }] }],
    ];
    for (const [rel, value] of linked) {
      const mock = await rig();
      await put(mock, exam, plainExam);
      await put(mock, opdracht, plainOpdracht);
      expect(min(mock)).toBe('1.3.0');
      await put(mock, rel, value);
      expect(min(mock), rel).toBe('1.5.0');
    }
  });

  it('keep an id in use and never delete a list', async () => {
    const mock = await rig();
    const list = stappen.files[REL];
    const without = (id: string) =>
      ({ ...list, onderwerpen: list.onderwerpen.filter((o) => o.id !== id) }) as unknown as Json;
    await expect(mock.writeJson(REL, without('ow-ketting'))).rejects.toMatchObject({
      code: 'edit_locked',
      message: expect.stringMatching(/^"Kettingregel" is in gebruik/),
    });
    await mock.writeJson(REL, without('ow-los'));
    await expect(mock.deleteFile(REL)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('are the bestuur’s; a docent reads', async () => {
    const mock = await rig('gebr-w', 'docent:wi');
    expect(await mock.eindtermenLijst(B)).toMatchObject({ id: '1025_vwo' });
    expect(await mock.readJson(REL)).toMatchObject({ id: '1025_vwo' });
    const refused = { code: 'forbidden', message: expect.stringMatching(/sectievoorzitter/) };
    await expect(mock.eindtermenWijzig(B, { soort: 'splits' })).rejects.toMatchObject(refused);
    await expect(mock.writeJson(REL, stappen.files[REL] as unknown as Json)).rejects.toMatchObject(
      refused,
    );
  });
});

describe('the names of what uses an onderwerp', () => {
  // As the core's `the_names_of_what_uses_an_onderwerp_follow_the_rights`.
  const link = { onderwerpen: ['ow-merk'] };
  const exam = (id: string, subject: string) => ({
    id,
    title: id,
    subject,
    kind: 'toets',
    questions: [{ id: 'q1', section: 'I', number: 1, max_points: 2, ...link }],
  });
  const change = {
    '2026-2027/exams/geheim.json': exam('geheim', 'nat'),
    'opdrachten/nat/opdracht.json': { id: 'nat', naam: 'Van nat', vakken: ['1023'], ...link },
    'gebruikers/gebr-n.json': { id: 'gebr-n', actief: true, isAdmin: false, vakken: ['nat'] },
  };

  it('are those that the login may open; the rest is a number', async () => {
    const docent = await (await rig('gebr-w', 'docent:wi', change)).onderwerpPlekken(B, 'ow-merk');
    expect(docent.toetsen.map((t) => [t.schooljaar, t.toets.title, t.vragen])).toEqual([
      ['2026-2027', 't1', ['q1']],
    ]);
    expect(docent.opdrachten.map((o) => o.naam).sort()).toEqual(['Oefenen', 'Van nat']);
    expect([docent.dichteToetsen, docent.dichteOpdrachten]).toEqual([1, 0]);
    expect(Object.keys(docent.toetsen[0]!.toets.questions[0]!)).toEqual([
      'id',
      'section',
      'number',
    ]);
    const admin = await (await rig('admin', 'beheer', change)).onderwerpPlekken(B, 'ow-merk');
    expect([admin.toetsen.length, admin.dichteToetsen]).toEqual([2, 0]);
  });

  it('are closed for another sectie and for an id outside the list', async () => {
    const nat = await rig('gebr-n', 'docent:nat', change);
    await expect(nat.onderwerpPlekken(B, 'ow-merk')).rejects.toMatchObject({ code: 'forbidden' });
    const wi = await rig('gebr-w', 'docent:wi', change);
    await expect(wi.onderwerpPlekken(B, 'ow-elders')).rejects.toMatchObject({
      code: 'invalid_argument',
    });
  });
});
