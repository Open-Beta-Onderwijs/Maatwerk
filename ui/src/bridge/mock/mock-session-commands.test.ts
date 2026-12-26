// SPDX-License-Identifier: AGPL-3.0-or-later

// Review 1.0 M12: the mock's session checks are the core's. Runs the table of the Rust test
// `m13_session_checked_commands_follow_the_login` (`tests/rights/session-commands.json`, its
// shape in docs/reference/rights.md "Commands") against the mock, every case for every login.

import { beforeEach, describe, expect, it } from 'vitest';
import sessionCommands from '../../../../tests/rights/session-commands.json';
import type { AiApi } from '../ai-api';
import type { DataChange, Json, PrintName } from '../api';
import type { EindtermenActie, EindtermenVraag } from '../../domain/eindtermen';
import { errorCode } from '../errors';
import { MockApi } from './mock-api';

interface Case {
  command: string;
  args: Record<string, unknown>;
  allowed: string[];
  /** The core's error code of an allowed call; the mock does not always get that far. */
  then?: string;
}
interface Table {
  logins: Record<string, string | null>;
  files: Record<string, Json>;
  cases: Case[];
}
const table = sessionCommands as unknown as Table;

const s = (v: unknown) => v as string;
const o = (v: unknown) => v as Record<string, unknown>;
const vraag = (a: Case['args']) => a as unknown as EindtermenVraag;
const key = (a: Case['args']) => [s(a.gebruiker), s(a.opdrachtId), 'claude'] as const;

/** The command's bridge method; a command of the table without one here fails the test. */
const CALLS: Record<string, (m: MockApi, a: Case['args']) => Promise<unknown>> = {
  ensure_year: (m, a) => m.ensureYear(s(a.year)),
  observatie_usage: (m) => m.observatieUsage(),
  school_usage: (m) => m.schoolUsage(),
  eindtermen_catalogus: (m, a) => m.eindtermenCatalogus(vraag(a)),
  eindtermen_lijst: (m, a) => m.eindtermenLijst(vraag(a)),
  leerlijn_lijst: (m, a) => m.leerlijnLijst(vraag(a), s(a.programma)),
  eindtermen_gebruik: (m, a) => m.eindtermenGebruik(vraag(a)),
  onderwerp_plekken: (m, a) => m.onderwerpPlekken(vraag(a), s(a.onderwerp)),
  eindtermen_wijzig: (m, a) => m.eindtermenWijzig(vraag(a), a.actie as EindtermenActie),
  onderwerp_namen: (m, a) => m.onderwerpNamen(a.opdrachten as string[]),
  vak_numbers: (m, a) => m.vakNumbers(s(a.year), s(a.vak)),
  exam_has_data: (m, a) => m.examHasData(s(a.year), s(a.vak), s(a.examId)),
  students_with_data: (m, a) => m.studentsWithData(s(a.year)),
  validate_data_folder: (m) => m.validateDataFolder(),
  accept_stamp: (m, a) => m.acceptStamp(s(a.relPath)),
  list_snapshots: (m) => m.listSnapshots(),
  migration_report: (m) => m.migrationReport(),
  snapshot_for_file: (m, a) => m.snapshotForFile(s(a.relPath)),
  rapporten_usage: (m) => m.rapportenUsage(),
  open_data_folder: (m, a) => m.openDataFolder(s(a.relPath)),
  open_path: (m, a) => m.openPath(s(a.target)),
  print_pdf: (m, a) => m.printPdf(s(a.pdfPath), a.name as PrintName),
  render_rapport_pdf: (m, a) =>
    m.renderRapportPdf(s(a.examId), a.students as unknown[], o(a.examInfo)),
  render_po_rapport_pdf: (m, a) =>
    m.renderPoRapportPdf(s(a.examId), a.students as unknown[], o(a.poInfo)),
  render_rubric_pdf: (m, a) => m.renderRubricPdf(o(a.rubricInfo)),
  render_rubric_svg: (m, a) => m.renderRubricSvg(o(a.rubricInfo)),
  ai_school_allows: (m) => m.ai.schoolAllows(),
  ai_detect: (m, a) => m.ai.detect(s(a.gebruiker), a.refresh === true),
  // The table's empty settings mean the defaults.
  ai_save_settings: (m, a) =>
    m.ai.saveSettings(s(a.gebruiker), {
      enabled: true,
      timeLimitMinutes: 5,
      noticeSeen: false,
      ...o(a.settings),
    }),
  ai_conversations: (m, a) => m.ai.conversations(s(a.gebruiker), s(a.opdrachtId)),
  ai_conversation: (m, a) => m.ai.conversation(...key(a)),
  ai_new_conversation: (m, a) => m.ai.newConversation(...key(a)),
  ai_context: (m, a) => m.ai.context(s(a.gebruiker), s(a.opdrachtId)),
  ai_save_context: (m, a) => m.ai.saveContext(s(a.gebruiker), s(a.opdrachtId), o(a.context)),
  ai_proposal: (m, a) => m.ai.proposal(...key(a), a.current as Record<string, string>),
  ai_apply: (m, a) =>
    m.ai.apply(
      ...key(a),
      a.current as Record<string, string>,
      a.hunks as Record<string, number[]>,
      a.images as string[],
    ),
  ai_proposal_image: (m, a) => (m.ai as AiApi).proposalImage(...key(a), s(a.path)),
};

const PIN = '12345';

/** A mock on the table's files, logged in as `role`. */
async function rig(role: string): Promise<MockApi> {
  const files = Object.entries(table.files).map(([p, v]) => [p, { text: JSON.stringify(v) }]);
  const mock = new MockApi({ files: Object.fromEntries(files), dirs: [] });
  const user = table.logins[role];
  if (role.startsWith('gast:')) await mock.loginGast(role.slice('gast:'.length));
  else if (user) await mock.setFirstPin(user, PIN, role);
  expect(mock.loggedIn).toBe(user);
  return mock;
}

/** How a call ended: null (fine), or its error (`code` undefined: a plain Error). */
async function outcome(call: Promise<unknown>): Promise<null | { code: string | undefined }> {
  return call.then(
    () => null,
    (e: unknown) => ({ code: errorCode(e) ?? undefined }),
  );
}

describe('the session-checked commands in the mock (review 1.0 M12)', () => {
  it('every command of the table has its mock method', () => {
    const listed = [...new Set(table.cases.map((c) => c.command))].sort();
    expect(Object.keys(CALLS).sort()).toEqual(listed);
  });

  describe.each(Object.keys(table.logins))('as %s', (role) => {
    it.each(table.cases.map((c) => [`${c.command} ${JSON.stringify(c.args)}`, c] as const))(
      '%s',
      async (_name, c) => {
        const mock = await rig(role);
        const args = { ...c.args };
        if (args.gebruiker === '$own') args.gebruiker = table.logins[role] ?? '';
        const call = CALLS[c.command];
        if (!call) throw new Error(`${c.command} has no mock method here`);
        const got = await outcome(call(mock, args));
        const refused = got?.code === 'forbidden' || got?.code === 'read_only';
        if (!c.allowed.includes(role)) {
          // A gast's write is `read_only`, any other refusal `forbidden`.
          if (role.startsWith('gast:')) expect(refused, JSON.stringify(got)).toBe(true);
          else expect(got).toEqual({ code: 'forbidden' });
        } else if (c.then) expect(refused, JSON.stringify(got)).toBe(false);
        else expect(got).toBeNull();
      },
    );
  });
});

describe('the role holds per call (rights::effective_role)', () => {
  let mock: MockApi;
  const set = (rel: string, change: Record<string, unknown>) =>
    mock.externalWrite(rel, { ...(JSON.parse(mock.peek(rel)!) as object), ...change } as Json);
  const forbidden = { code: 'forbidden' };

  it('a deactivated teacher reads and calls nothing more', async () => {
    mock = await rig('docent:nat');
    expect(await mock.readJson('2025-2026/exams/t-nat.json')).toMatchObject({ id: 't-nat' });
    set('gebruikers/gebr-nat.json', { actief: false });
    await expect(mock.readJson('2025-2026/exams/t-nat.json')).rejects.toMatchObject(forbidden);
    expect(await mock.readAllJson('2025-2026/exams')).toEqual([]);
    await expect(mock.vakNumbers('2025-2026', 'nat')).rejects.toMatchObject(forbidden);
    await expect(mock.ensureYear('2025-2026')).rejects.toMatchObject({
      ...forbidden,
      message: 'Niet ingelogd.',
    });
    // What the login screen shows stays readable.
    expect(await mock.readJson('school.json')).toMatchObject({ naam: 'School' });
  });

  it('a bestuur or admin who is none any more falls back to docent', async () => {
    mock = await rig('bestuur:nat');
    await mock.studentsWithData('2025-2026');
    set('school.json', { secties: {} });
    await expect(mock.studentsWithData('2025-2026')).rejects.toMatchObject(forbidden);
    expect(await mock.examHasData('2025-2026', 'nat', 't-nat')).toBe(true);

    mock = await rig('beheer');
    await mock.listSnapshots();
    set('gebruikers/admin.json', { isAdmin: false });
    await expect(mock.listSnapshots()).rejects.toMatchObject(forbidden);
    await expect(mock.resetPin('gebr-nat')).rejects.toMatchObject(forbidden);
  });

  it('an admin flag behind a teacher login is no admin', async () => {
    mock = await rig('docent:nat');
    set('gebruikers/gebr-nat.json', { isAdmin: true });
    await expect(mock.listSnapshots()).rejects.toMatchObject({ code: 'forbidden' });
    await expect(mock.rapportenUsage()).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('one opdracht.json (read_json)', () => {
  it('a gast reads its own vak, not another one; as the folder read', async () => {
    const mock = await rig('gast:nat');
    for (const vak of ['nat', 'bio'])
      mock.externalWrite(`opdrachten/o-${vak}/opdracht.json`, { id: `o-${vak}`, vakken: [vak] });
    mock.externalWriteText('opdrachten/o-stuk/opdracht.json', '{');
    const rel = (id: string): string => `opdrachten/${id}/opdracht.json`;
    expect(await mock.readJson(rel('o-nat'))).toMatchObject({ id: 'o-nat' });
    expect((await mock.readJsonVersioned(rel('o-nat'))).data).toMatchObject({ id: 'o-nat' });
    await expect(mock.readJson(rel('o-bio'))).rejects.toMatchObject({ code: 'forbidden' });
    await expect(mock.readJsonVersioned(rel('o-bio'))).rejects.toMatchObject({ code: 'forbidden' });
    expect(await mock.readJson(rel('o-weg'))).toBeNull();
    await expect(mock.readJson(rel('o-stuk'))).rejects.toMatchObject({ code: 'corrupt_json' });
  });
});

describe('data:changed (Access::may_see_change)', () => {
  const EXAM = '2025-2026/exams/t-nat.json';
  const BIO = '2025-2026/exams/t-bio.json';
  let mock: MockApi;
  let seen: string[];

  async function listen(role: string): Promise<void> {
    mock = await rig(role);
    seen = [];
    mock.onDataChanged((c: DataChange[]) => seen.push(...c.map((x) => `${x.kind} ${x.relPath}`)));
  }
  beforeEach(() => listen('docent:nat'));

  it('names only what the login reads', async () => {
    const all = (): void => {
      mock.externalWrite(EXAM, { id: 't-nat', subject: 'nat' });
      mock.externalWrite(BIO, { id: 't-bio', subject: 'bio' });
      mock.externalWrite('2025-2026/scores/bio/1.json', {});
      mock.externalWrite('instellingen.json', {});
      mock.externalWrite('elders/x.json', {});
      mock.externalWrite('school.json', { naam: 'S', secties: { nat: { gast: true } } });
      mock.externalWrite('opdrachten/o1/opdracht.json', { id: 'o1', vakken: ['bio'] });
    };
    all();
    expect(seen).toEqual([
      `changed ${EXAM}`,
      'changed school.json',
      'added opdrachten/o1/opdracht.json',
    ]);
    await listen('gast:nat');
    all();
    expect(seen).toEqual([`changed ${EXAM}`, 'changed school.json']);
    await listen('beheer');
    all();
    expect(seen).toHaveLength(6); // all but the unknown path
    await listen('none');
    all();
    expect(seen).toEqual(['changed school.json']);
  });

  it('an unreadable exam reaches only the admin, a deleted one is judged by its path', async () => {
    mock.externalWriteText(EXAM, '{');
    expect(seen).toEqual([]);
    mock.externalDelete(EXAM);
    expect(seen).toEqual([`deleted ${EXAM}`]);
    await listen('beheer');
    mock.externalWriteText(EXAM, '{');
    expect(seen).toEqual([`changed ${EXAM}`]);
  });

  it('a bericht reaches every login but a gast; the read state only its owner', async () => {
    const all = (): void => {
      mock.externalWrite('berichten/toets_2025-2026_t-nat/1.json', {});
      mock.externalWrite('berichten-gelezen/gebr-nat.json', {});
      mock.externalWrite('berichten-gelezen/gebr-bio.json', {});
    };
    all();
    expect(seen).toEqual([
      'added berichten/toets_2025-2026_t-nat/1.json',
      'added berichten-gelezen/gebr-nat.json',
    ]);
    for (const role of ['gast:nat', 'none']) {
      await listen(role);
      all();
      expect(seen).toEqual([]);
    }
  });

  it('a deactivated teacher hears only what the login screen reads', async () => {
    mock.externalWrite('gebruikers/gebr-nat.json', { id: 'gebr-nat', actief: false });
    seen = [];
    mock.externalWrite(EXAM, { id: 't-nat', subject: 'nat' });
    mock.externalWrite('school.json', { naam: 'S' });
    expect(seen).toEqual(['changed school.json']);
  });
});

describe('tamperedFiles and rubricUsage (READ_RULES with a login)', () => {
  it('tamperedFiles names only paths the login reads; an exam has no vak to judge by', async () => {
    const tampered = [
      '2025-2026/scores/nat/1.json',
      '2025-2026/scores/bio/1.json',
      'rubrics/r.json',
    ];
    const run = async (role: string) => {
      const mock = await rig(role);
      mock.tampered = tampered;
      return mock.tamperedFiles();
    };
    expect(await run('docent:nat')).toEqual(['2025-2026/scores/nat/1.json']);
    expect(await run('beheer')).toEqual(tampered);
    await expect(run('none')).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('rubricUsage counts only the exams the login reads', async () => {
    for (const [role, uses] of [
      ['docent:nat', undefined],
      ['docent:bio', 1],
    ] as const) {
      const mock = await rig(role);
      mock.externalWrite('2025-2026/exams/p.json', { id: 'p', subject: 'bio', rubric_id: 'r' });
      expect((await mock.rubricUsage()).r?.length).toBe(uses);
    }
  });
});
