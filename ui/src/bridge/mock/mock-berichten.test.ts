// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock's berichten follow the core (`maatwerk_core::berichten` tests): decision 100 rights
// (the admin reads every thread), tags, Bewerken, Verwijderen, read state and the menu.

import { describe, expect, it } from 'vitest';
import { TEST_SCHOOL } from '../../../tests/test-school';
import { MockApi, type MockSeed } from './mock-api';
import type { MessageInput, Tag, TagKind } from '../api';

const Y = '2025-2026';
const T1 = `toets_${Y}_t1`;
const OP1 = 'opdracht_opdracht_1';
const MARK = '\uFFFC';

/** As the core tests: A (3a), B (4a) and voorzitter V of nat, C of bio, the admin (`adminVak`). */
function rig(adminVak = 'nat', more: Record<string, unknown> = {}): MockApi {
  const files: MockSeed['files'] = {};
  const put = (rel: string, v: unknown) => (files[rel] = { text: JSON.stringify(v) });
  for (const [id, isAdmin, vak] of [
    ['admin', true, adminVak],
    ['gebr-a', false, 'nat'],
    ['gebr-b', false, 'nat'],
    ['gebr-v', false, 'nat'],
    ['gebr-c', false, 'bio'],
  ] as const) {
    put(`gebruikers/${id}.json`, { id, isAdmin, actief: true, vakken: [vak] });
  }
  put('school.json', {
    ...TEST_SCHOOL,
    naam: 'S',
    minAppVersion: '0.40.0',
    secties: { nat: { voorzitter: 'gebr-v', gast: true } },
  });
  put(`${Y}/groups/3a.json`, {
    id: '3a',
    subject: 'nat',
    jaarlaag: '3',
    schoolsoort: ['Havo'],
    docenten: ['gebr-a'],
  });
  put(`${Y}/groups/4a.json`, {
    id: '4a',
    subject: 'nat',
    jaarlaag: '4',
    schoolsoort: ['Havo'],
    docenten: ['gebr-b'],
  });
  put(`${Y}/exams/t1.json`, {
    id: 't1',
    title: 'H1',
    kind: 'toets',
    subject: 'nat',
    jaarlaag: '3',
    schoolsoort: ['Havo'],
    volgnummer: 302,
  });
  put(`${Y}/exams/t1h.json`, {
    id: 't1h',
    title: 'H1 herkansing',
    kind: 'toets',
    subject: 'nat',
    jaarlaag: '3',
    parent_id: 't1',
  });
  put(`${Y}/exams/p1.json`, { id: 'p1', title: 'PO', kind: 'po', subject: 'nat', jaarlaag: '3' });
  put('opdrachten/opdracht_1/opdracht.json', {
    id: 'opdracht_1',
    naam: 'Eenheden',
    vakken: ['nat'],
  });
  for (const [rel, v] of Object.entries(more)) put(rel, v);
  return new MockApi({ files, dirs: [] });
}

async function as(api: MockApi, id: string, role?: string): Promise<void> {
  await api.logout();
  await api
    .setFirstPin(id, '12345', role as never)
    .catch(() => api.verifyPin(id, '12345', role as never));
}

const text = (t: string): MessageInput => ({ text: t });
const tag = (kind: TagKind, id: string, label: string): Tag => ({ kind, id, label });

describe('mock berichten', () => {
  it('decision 100: who reads an exam thread', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    await api.berichtenPost(T1, text('Vraag 3 is lastig'));
    for (const id of ['gebr-a', 'gebr-v', 'admin']) {
      await as(api, id, 'docent');
      expect((await api.berichtenThread(T1)).messages, id).toHaveLength(1);
    }
    for (const id of ['gebr-b', 'gebr-c']) {
      await as(api, id);
      await expect(api.berichtenThread(T1), id).rejects.toMatchObject({ code: 'forbidden' });
    }
    await api.logout();
    await api.loginGast('nat');
    await expect(api.berichtenThread(T1)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await api.berichtenThreads()).toEqual([]);
  });

  it("the exam's groups decide who reads its thread (review M3.4 M1)", async () => {
    const group = (id: string, soort: string, docent: string) => ({
      [`${Y}/groups/${id}.json`]: {
        id,
        subject: 'nat',
        jaarlaag: '3',
        schoolsoort: [soort],
        docenten: [docent],
      },
    });
    const groups = { ...group('3b', 'Havo', 'gebr-b'), ...group('3g', 'Gymnasium', 'gebr-v') };
    const linked = async (groepen?: string[]) => {
      const e = { subject: 'nat', jaarlaag: '3', schoolsoort: ['Havo'], groepen };
      const api = rig('nat', {
        ...groups,
        [`${Y}/exams/t1.json`]: { ...e, id: 't1', title: 'H1' },
        [`${Y}/exams/t1h.json`]: { ...e, id: 't1h', title: 'H1', parent_id: 't1' },
      });
      await as(api, 'admin');
      return (await api.berichtenThread(T1)).linked;
    };
    expect(await linked()).toEqual(['gebr-a', 'gebr-b']);
    // 3b is unticked; 3g takes the exam though the exam's own schoolsoort is Havo.
    expect(await linked(['3a', '3g'])).toEqual(['gebr-a', 'gebr-v']);
  });

  it('the admin reads every opdracht thread, also of another vak (user, 2026-12-05)', async () => {
    const api = rig('bio');
    await as(api, 'gebr-b');
    await api.berichtenPost(OP1, text('Opgave 2 klopt niet'));
    expect((await api.berichtenThread(OP1)).linked).toEqual(['gebr-a', 'gebr-b', 'gebr-v']);
    await as(api, 'admin');
    expect((await api.berichtenThread(OP1)).messages).toHaveLength(1);
    await api.berichtenPost(OP1, text('Pas ik aan'));
    expect(await api.berichtenThreads()).toMatchObject([
      { thread: OP1, code: null, examType: null, diagnostic: false },
    ]);
    await as(api, 'gebr-c');
    await expect(api.berichtenThread(OP1)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('a tagged colleague reads until the tag is deleted', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    const m = await api.berichtenPost(T1, {
      text: `Kijk even ${MARK}`,
      tags: [tag('collega', 'gebr-b', 'B')],
    });
    await as(api, 'gebr-b');
    expect((await api.berichtenThread(T1)).messages).toHaveLength(1);
    await api.berichtenPost(T1, text('Doe ik'));
    await as(api, 'gebr-a');
    await api.berichtenDelete(T1, m.id);
    await as(api, 'gebr-b');
    await expect(api.berichtenThread(T1)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('decision 121: tag kinds per thread, and the tag marks must match', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    const one = (thread: string, kind: TagKind) =>
      api.berichtenPost(thread, { text: `x ${MARK}`, tags: [tag(kind, '1', 'L')] });
    await expect(one(OP1, 'leerling')).rejects.toMatchObject({ code: 'invalid_argument' });
    await expect(one(OP1, 'vraag')).rejects.toMatchObject({ code: 'invalid_argument' });
    await one(OP1, 'observatie');
    await expect(one(`toets_${Y}_p1`, 'vraag')).rejects.toMatchObject({
      code: 'invalid_argument',
    });
    await one(`toets_${Y}_p1`, 'categorie');
    await one(T1, 'leerling');
    await expect(
      api.berichtenPost(T1, { text: 'geen tag', tags: [tag('vraag', '1', 'V')] }),
    ).rejects.toMatchObject({ message: 'De tags van het bericht kloppen niet met de tekst.' });
    await expect(api.berichtenPost(T1, text('   '))).rejects.toMatchObject({
      message: 'Een leeg bericht wordt niet verstuurd.',
    });
  });

  it('only the author edits or deletes; a deleted message keeps its place', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    const m = await api.berichtenPost(T1, text('Eerst'));
    const edited = await api.berichtenEdit(T1, m.id, text('Daarna'));
    expect(edited).toMatchObject({ text: 'Daarna', id: m.id });
    expect(edited.editedAt).toBeTruthy();
    await as(api, 'gebr-v');
    await expect(api.berichtenEdit(T1, m.id, text('x'))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await as(api, 'gebr-a');
    const gone = await api.berichtenDelete(T1, m.id);
    expect(gone).toMatchObject({ text: '', tags: [], deleted: true });
    await expect(api.berichtenEdit(T1, m.id, text('x'))).rejects.toMatchObject({
      message: 'Dit bericht is verwijderd.',
    });
  });

  it('a resit has its own thread (review 48 M1); a gone exam hides it', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    await api.berichtenPost(`toets_${Y}_t1h`, text('Herkansing'));
    expect((await api.berichtenThread(`toets_${Y}_t1h`)).messages).toHaveLength(1);
    expect((await api.berichtenThread(T1)).messages).toHaveLength(0);
    api.externalDelete(`${Y}/exams/t1h.json`);
    await api.berichtenPost(T1, text('Hoi'));
    api.externalDelete(`${Y}/exams/t1.json`); // another machine (the lock guard keeps it here)
    expect(await api.berichtenThreads()).toEqual([]);
  });

  it('the menu preview names a tagged colleague by full name (decision 165)', async () => {
    const api = rig();
    api.externalWrite('gebruikers/gebr-b.json', {
      id: 'gebr-b',
      voornaam: 'Jan',
      tussenvoegsel: 'de',
      achternaam: 'Vries',
      isAdmin: false,
      actief: true,
      vakken: ['nat'],
    });
    await as(api, 'gebr-a');
    await api.berichtenPost(T1, {
      text: `${MARK} en ${MARK}`,
      tags: [
        tag('collega', 'gebr-b', 'J. de Vries (VRI)'),
        tag('collega', 'gebr-v', 'V. Voorzitter'),
      ],
    });
    await as(api, 'gebr-v');
    expect((await api.berichtenThreads())[0]!.preview).toBe('@Jan de Vries en @V. Voorzitter');
  });

  it('unread counts, the menu preview and the read state', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    await api.berichtenPost(T1, {
      text: `${MARK} en ${MARK} bij ${MARK}`,
      tags: [
        tag('collega', 'gebr-v', 'V. Voorzitter'),
        tag('leerling', '1', 'Anna'),
        tag('vraag', '3', '3'),
      ],
    });
    expect((await api.berichtenThreads())[0]).toMatchObject({
      unread: 0,
      tagged: 0,
      code: 'H302',
      examType: '',
      diagnostic: false,
    });
    await as(api, 'gebr-v');
    const [row] = await api.berichtenThreads();
    expect(row).toMatchObject({
      thread: T1,
      title: 'H1',
      unread: 1,
      tagged: 1,
      previewAuthor: 'gebr-a',
      preview: '@V. Voorzitter en &leerling bij #3',
    });
    const at = await api.berichtenMarkRead(T1);
    expect(at).toBeTruthy();
    expect((await api.berichtenThreads())[0]).toMatchObject({ unread: 0 });
    // 0.47 (decision 199): its own file, which the generic methods refuse; the user file stays.
    const state = JSON.parse(api.peek('berichten-gelezen/gebr-v.json') ?? 'null') as {
      gelezen: unknown;
    };
    expect(state.gelezen).toEqual({ [T1]: at });
    const user = (await api.readJson('gebruikers/gebr-v.json')) as Record<string, unknown>;
    expect(user.berichtenGelezen).toBeUndefined();
    await expect(api.readJson('berichten-gelezen/gebr-v.json')).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('the first message raises minAppVersion; the generic methods refuse berichten/', async () => {
    const api = rig();
    await as(api, 'gebr-a');
    const m = await api.berichtenPost(T1, text('Hoi'));
    expect(((await api.readJson('school.json')) as { minAppVersion: string }).minAppVersion).toBe(
      '0.41.0',
    );
    const file = `berichten/${T1}/${m.id}.json`;
    await expect(api.readJson(file)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(api.readAllJson(`Berichten/${T1}`)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(api.writeJson(file, {})).rejects.toMatchObject({ code: 'forbidden' });
    await expect(api.deleteFile(file)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(api.berichtenThread('../x')).rejects.toMatchObject({ code: 'invalid_argument' });
  });
});
