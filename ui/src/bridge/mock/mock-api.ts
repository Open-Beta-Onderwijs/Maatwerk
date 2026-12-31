// SPDX-License-Identifier: AGPL-3.0-or-later

// In-memory backend for `npm run dev:mock`, Vitest and Playwright. Emulates the
// reference main process (docs/archive/phase-1/reference/ipc-api.md) on a virtual data folder
// seeded from tools/fixtures (plain JSON of the current format, data-files-v3.md): CAS
// on the SHA-1 of the file bytes, own writes are not echoed, external writes
// (test hooks below) emit `data:changed`. Typst calls return canned output.
// Integrity stamps (C19) are not computed. PINs (Step 7b) are stored as
// `mock$<pin>`, not hashed: the rules (4-8 digits, delays, session, admin
// checks) match maatwerk-core::auth. Nothing is persisted: a reload starts over.

import { PIN_USER_FIELDS, USER_PATH, hasTemporaryPin, publicUser } from '../../domain/gebruikers';
import type {
  BatchJob,
  BatchOptions,
  ChosenFolder,
  DataChange,
  DataCheck,
  DataFolderStatus,
  MigrationStatus,
  ProblemInfo,
  PinCheck,
  NewAdminInput,
  RubricUse,
  RapportenYear,
  RapportenCleanup,
  SnapshotEntry,
  ImageStored,
  Json,
  MaatwerkApi,
  OpdrachtImage,
  PrintName,
  RenderedBatch,
  RenderedPdf,
  RenderedSvg,
  Unsubscribe,
} from '../api';
import { backendError } from '../errors';

/** An injected fault: rejects with `io`, like a failed disk access in the backend. */
function faultError(message: string, args: unknown[]) {
  return backendError('io', message, typeof args[0] === 'string' ? { path: args[0] } : {});
}
import type {
  CopiedTo,
  ObsSharedWith,
  RubricCopiedTo,
  EditorClickJump,
  EditorCompletions,
  EditorCursorJump,
  EditorHover,
  EditorOpened,
  EditorRange,
  EditorUpdateEvent,
  Message,
  MessageInput,
  ProjectFileInfo,
  ThreadSummary,
  ThreadView,
  Value,
} from '../bindings';
import { MockAi } from './mock-ai';
import { vakNumbersInSteps } from './mock-numbers';
import { readFormats, type VakNumbers } from '../../domain/numbers';
import type {
  EindtermenActie,
  EindtermenCatalogus,
  EindtermenGebruik,
  OnderwerpPlekken,
  EindtermenGewijzigd,
  EindtermenVraag,
  LeerlijnStand,
  LijstStand,
  OpdrachtOnderwerpen,
} from '../../domain/eindtermen';
import { obsUsageOf, type ObsUsage } from '../../domain/obs-locks';
import type {
  HernummerPlan,
  HernummerUitkomst,
  SchoolUsage,
  VakCatalogue,
} from '../../domain/vak-catalogue';
import * as eindtermen from './mock-eindtermen';
import { BEOORDELING_MIN_APP_VERSION, needs16 } from './mock-beoordeling';
import { instellingProblem, renumberDraft, schoolUsage, vakCatalogue } from './mock-school';
import { MockEditor } from './mock-editor';
import { cannedPdf } from './pdf';
import { currentSchoolYear, stampMeta } from '../../domain/ids';
import { requiredVersion } from './mock-version';
import { checkRubric, lockedChanges, type Rubric } from '../../domain/rubric';
import { snapshotSettings } from '../../domain/snapshot-settings';
import { snapshotKinds } from './mock-snapshots';
import { hasData } from '../../domain/has-data';
import { lockGuard, type LockFiles } from './mock-locks';
import { lastAdminRefusal } from './mock-admins';
import { schoolVakken } from '../../../../tools/fixtures/vakken.mjs';
import { strList } from '../../domain/rights';
import { sectieCopyVakken, vakkenFit } from '../../domain/vakken';
import { rubricCopy, withVak } from './mock-share';
import * as berichten from './mock-berichten';
import { isTotalExam, TOTAL_EXAM_MIN_APP_VERSION, totalExamProblem } from '../../domain/total-exam';
import {
  addLetter,
  duplicateProblem,
  groupOf,
  letterOf,
  versieProblem,
  VERSIES_MIN_APP_VERSION,
  type Versioned,
} from '../../domain/versies';
import { MockRights, type UserRecord } from './mock-rights';

/** A snapshot of a data folder: file contents (text or base64) and folders. */
export interface MockSeed {
  files: Record<string, { text: string } | { base64: string }>;
  dirs: string[];
}

export const MOCK_DATA_DIR = 'C:\\Maatwerk-mock\\data';
/** The vak codes of an opdracht (`vakken`), observatie (`subjects`) or rubric (`subject`). */
function vakCodes(v: unknown): string[] {
  const o = (v ?? {}) as Record<string, unknown>;
  const list = (x: unknown) =>
    Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];
  const out = [...list(o.vakken), ...list(o.subjects)];
  if (!out.length && typeof o.subject === 'string') out.push(o.subject);
  return out;
}

/** Removes observatie `id` from a rubric's links, at the top and in every category. */
function dropObsLink(rubric: Record<string, unknown>, id: string): void {
  const strip = (m: Record<string, unknown>) => {
    if (Array.isArray(m.obs_ids)) m.obs_ids = m.obs_ids.filter((x) => x !== id);
  };
  strip(rubric);
  if (Array.isArray(rubric.categories))
    for (const c of rubric.categories)
      if (c && typeof c === 'object') strip(c as Record<string, unknown>);
}

/** The app version the mock backend reports (`dataFolderStatus`); tests compare against it. */
export const MOCK_APP_VERSION = '1.6.0';
/** `migrate_13::MIN_APP_VERSION`: what a new folder asks for. */
export const NEW_FOLDER_MIN_APP_VERSION = '1.3.0';
/** `rights::RIGHTS_MIN_APP_VERSION`: raised at every login (step 35). */
const RIGHTS_MIN_APP_VERSION = '0.26.0';
export const MOCK_LOG_DIR =
  'C:\\Users\\docent\\AppData\\Local\\nl.openbetaonderwijs.maatwerk\\logs';
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'];
const MIME: Record<string, string> = {
  png: 'image/png',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  webp: 'image/webp',
};
const BASE_ASSIGNMENT = '#import "lib.typ": *\n\n// Nieuwe opdracht (mock-sjabloon)\n';
export const MAIN_TYP = '// maatwerk-main 1 (mock)\n#include "opdracht.typ"\n';
export const LIB_TYP = '// maatwerk-lib 2 (mock)\n';
/** The mock's bundled versions; a copy with an older version line counts as outdated. */
const BUNDLED: Record<string, { text: string; marker: string; version: number }> = {
  'main.typ': { text: MAIN_TYP, marker: '// maatwerk-main ', version: 1 },
  'lib.typ': { text: LIB_TYP, marker: '// maatwerk-lib ', version: 2 },
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function sha1(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function parent(relPath: string): string {
  const i = relPath.lastIndexOf('/');
  return i < 0 ? '' : relPath.slice(0, i);
}

function baseName(relPath: string): string {
  return relPath.slice(relPath.lastIndexOf('/') + 1);
}

function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i <= 0 ? '' : name.slice(i + 1).toLowerCase();
}

function stem(name: string): string {
  const i = name.lastIndexOf('.');
  return i <= 0 ? name : name.slice(0, i);
}

/** Directory order on NTFS (quirk B31): ordinal on upper-cased names. */
function ntfsOrder(a: string, b: string): number {
  const ua = a.toUpperCase();
  const ub = b.toUpperCase();
  return ua < ub ? -1 : ua > ub ? 1 : 0;
}

function metaOf(data: unknown): Record<string, unknown> | null {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const meta = (data as { _meta?: unknown })._meta;
    return meta && typeof meta === 'object' ? (meta as Record<string, unknown>) : null;
  }
  return null;
}

// "Remweg auto!" -> "Remweg-auto" (main.js:255-262).
function cleanImageName(name: string): string {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** maatwerk-core::auth::delay_after, in ms. */
export function pinDelayMs(failures: number): number {
  return failures < 2 ? 0 : Math.min(2 ** Math.min(failures - 1, 6), 60) * 1000;
}

/** A new PIN: 5-8 digits (decision 220; a stored 4-digit PIN still logs in). */
function checkPinFormat(pin: string): void {
  if (!/^\d{5,8}$/.test(pin))
    throw backendError('invalid_argument', 'Een pincode heeft 5 tot 8 cijfers.');
}

/** As `rights::outgoing`: a user record without its PIN fields (step 55a.3). */
function outgoing<T>(relPath: string, data: T): T {
  return USER_PATH.test(relPath) ? publicUser(data) : data;
}

function checkOpdrachtId(id: string): void {
  if (!/^[\w-]+$/.test(String(id ?? '')))
    throw backendError('invalid_argument', 'Ongeldige opdracht.');
}

export class MockApi implements MaatwerkApi {
  /** Opdracht ids whose jobs fail in `renderAssignmentBatch` (step 32c tests). */
  batchFailures: string[] = [];
  private files = new Map<string, Uint8Array>();
  private dirs = new Set<string>();
  private session: Record<string, unknown> | null = null;
  private presence: { userId: string; state: Record<string, unknown> } | null = null;
  private dataListeners = new Set<(changes: DataChange[]) => void>();
  private progressListeners = new Set<(p: { done: number; total: number }) => void>();
  private pdfUrls = new Map<string, string>();
  private pdfs = new Map<string, Uint8Array>();
  /** What `dataFolderStatus` reports; tests set an error to show the startup error screen. */
  folderStatus: DataFolderStatus = {
    dataDir: MOCK_DATA_DIR,
    error: null,
    appVersion: MOCK_APP_VERSION,
    readOnly: null,
    source: 'besideApp',
  };
  /** What the folder dialog of `chooseDataFolder` picks: a folder, `null` (cancelled), an
   *  empty folder or a refusal; tests set it. */
  pickedFolder: string | null | { refused: string } | { empty: string } = null;
  /** The empty folder `chooseDataFolder` picked last, for `startNewDataFolder`. */
  private pendingEmpty: string | null = null;
  /** What `validateDataFolder` reports; tests fill it. */
  dataCheck: DataCheck = { filesChecked: 0, issues: [] };
  /** What `tamperedFiles` reports; tests fill it. */
  tampered: string[] = [];
  /** Logged-in user and wrong attempts (maatwerk-core::auth::Auth). */
  private authSession: string | null = null;
  /** The role of the login (step 35): `docent`, `bestuur:<vak>`, `beheer` or `gast:<vak>`. */
  private authRole: string | null = null;
  /** The rights of the core and the shell, on this folder and login (`mock-rights.ts`). */
  private readonly rights = new MockRights({
    session: () =>
      this.authSession && this.authRole ? { userId: this.authSession, role: this.authRole } : null,
    readText: (p) => this.readText(p),
    jsonFilesIn: (d) => this.jsonFilesIn(d),
  });
  /** The AI assistant against a scripted fake (`mock-ai.ts`), for this login. */
  readonly ai = new MockAi(() => this.readText('instellingen.json'), this.rights);

  /** A gast is logged in (step 36): every write is refused, presence excepted. */
  private get guest(): boolean {
    return this.authRole?.startsWith('gast:') === true;
  }

  /** As `Storage::check_writable`: a gast writes nothing but presence (any case, review 35-36 n4). */
  private guestRefuses(relPath: string): boolean {
    const slash = relPath.indexOf('/');
    const presence = slash > 0 && relPath.slice(0, slash).toLowerCase() === 'aanwezigheid';
    return this.guest && !presence;
  }
  private pinFailures = new Map<string, { count: number; last: number }>();
  /** Snapshot names (newest first) and the files each holds; tests fill them. */
  snapshots: { name: string; files: Record<string, Json> }[] = [];
  /** Calls made through the bridge, for tests (`[method, ...args]`). */
  readonly calls: [string, ...unknown[]][] = [];
  /** The live editor sessions (Step 8b); tests read `editor.updates`. */
  readonly editor = new MockEditor();

  constructor(seed: MockSeed = { files: {}, dirs: [] }) {
    for (const [rel, content] of Object.entries(seed.files)) {
      this.putFile(
        rel,
        'text' in content ? encoder.encode(content.text) : fromBase64(content.base64),
      );
    }
    for (const dir of seed.dirs) this.mkdir(dir);
    // seed_initial_data() in maatwerk-core
    if (this.isNewFolder()) this.seedSchool();
    this.mkdir('afbeeldingen');
    this.mkdir('opdrachten');
    this.tidyPresence();
  }

  /**
   * `Storage::is_new_folder`: no users, no years, no `config.json` and no key file (or its
   * copy). The mock has no encrypted names.
   */
  private isNewFolder(): boolean {
    const paths = [...this.files.keys()];
    return (
      !paths.some((p) => /^gebruikers\/[^/]+\.json$/.test(p)) &&
      ![...this.dirs].some((d) => /^\d{4}-\d{4}$/.test(d)) &&
      !this.files.has('config.json') &&
      !this.files.has('sleutels.json') &&
      !this.files.has('snapshots/sleutels.json')
    );
  }

  /**
   * `Storage::seed_school` (decision 228, review 1.0 m31): a new folder gets `school.json` with
   * the floor `minAppVersion`, before anything else is written.
   */
  private seedSchool(): void {
    if (this.files.has('school.json')) return;
    // `migrate_13::new_school`.
    const vakken = schoolVakken({
      schoolsoorten: ['Havo', 'Vwo', 'Gymnasium'],
      secties: ['nat', 'bio', 'schk', 'wi'],
    });
    const school = stampMeta({ minAppVersion: NEW_FOLDER_MIN_APP_VERSION, ...vakken }, null, null);
    this.putFile('school.json', encoder.encode(JSON.stringify(school, null, 2) + '\n'));
  }

  /** The `userId` in a presence file, or null when it does not read. */
  private presenceUserId(path: string): unknown {
    try {
      return (JSON.parse(this.readText(path) ?? '') as { userId?: unknown }).userId ?? null;
    } catch {
      return null;
    }
  }

  /**
   * `presence::tidy` at start (decision 180): every file in `aanwezigheid/` but a readable
   * `<userId>.json` naming that user goes; a read-only folder is left alone.
   */
  private tidyPresence(): void {
    if (this.readOnly()) return;
    for (const path of [...this.files.keys()]) {
      const m = /^aanwezigheid\/([^/]+)$/.exec(path);
      if (!m) continue;
      const id = m[1]!.endsWith('.json') ? m[1]!.slice(0, -5) : '';
      if (!id || this.presenceUserId(path) !== id) this.files.delete(path);
    }
  }

  // ── Virtual file system ───────────────────────────────────────────────────

  private mkdir(relPath: string): void {
    for (let dir = relPath; dir; dir = parent(dir)) this.dirs.add(dir);
  }

  private putFile(relPath: string, bytes: Uint8Array): void {
    this.mkdir(parent(relPath));
    this.files.set(relPath, bytes);
  }

  private list(dirRelPath: string): string[] {
    const prefix = dirRelPath ? `${dirRelPath}/` : '';
    const names = new Set<string>();
    for (const path of [...this.files.keys(), ...this.dirs]) {
      if (path.startsWith(prefix) && path.length > prefix.length) {
        names.add(path.slice(prefix.length).split('/')[0]!);
      }
    }
    return [...names].sort(ntfsOrder);
  }

  private readText(relPath: string): string | null {
    const bytes = this.files.get(relPath);
    return bytes ? decoder.decode(bytes) : null;
  }

  private faults = new Map<string, { pathPart: string; message: string }>();

  /**
   * Records the call; throws the injected fault when one matches (the async
   * method then rejects with `io`, like a failed disk access in the backend).
   */
  private record(method: string, args: unknown[]): void {
    this.calls.push([method, ...args]);
    const fault = this.faultFor(method, args);
    // writeJson checks its fault after the write hooks ran (`writeJson`).
    if (fault && method !== 'writeJson') throw faultError(fault, args);
  }

  private faultFor(method: string, args: unknown[]): string | null {
    const fault = this.faults.get(method);
    if (!fault) return null;
    const path = typeof args[0] === 'string' ? args[0] : '';
    return path.includes(fault.pathPart) ? fault.message : null;
  }

  // ── Test hooks (not part of MaatwerkApi) ──────────────────────────────────

  /**
   * Makes `method` fail for paths containing `pathPart` until cleared: it rejects
   * with code `io` and `message`.
   */
  fail(method: string, pathPart = '', message = 'EBUSY: resource busy or locked'): void {
    this.faults.set(method, { pathPart, message });
  }

  clearFaults(): void {
    this.faults.clear();
  }

  private writeDelayMs = 0;

  /** Makes every writeJson take `ms` (like a slow OneDrive folder), to test fast entry (U2). */
  slowWrites(ms: number): void {
    this.writeDelayMs = ms;
  }

  private slowRead: { pathPart: string; ms: number } | null = null;

  /** Makes readTextFileVersioned of paths containing `pathPart` take `ms` (review 1.0 m54). */
  slowReads(pathPart: string, ms: number): void {
    this.slowRead = { pathPart, ms };
  }

  private writeHooks: { pathPart: string; run: () => void }[] = [];

  /**
   * Runs `run` once, when a writeJson for a path containing `pathPart` starts, before its CAS
   * check: a colleague's write landing between a pre-check and the write (review 23 m1).
   */
  beforeWrite(pathPart: string, run: () => void): void {
    this.writeHooks.push({ pathPart, run });
  }

  /** A colleague's write arriving through OneDrive: changes the file and emits `data:changed`. */
  externalWrite(relPath: string, data: Json): void {
    const kind = this.files.has(relPath) ? 'changed' : 'added';
    this.putFile(relPath, encoder.encode(JSON.stringify(data, null, 2)));
    this.emit([{ relPath, kind, meta: metaOf(data) }]);
  }

  /** A colleague's delete arriving through OneDrive. */
  externalDelete(relPath: string): void {
    if (!this.files.delete(relPath)) return;
    this.emit([{ relPath, kind: 'deleted', meta: null }]);
  }

  /** Every `opdracht.json`, past the read rules (tests: a gast does not read other vakken's). */
  allOpdrachten(): Json[] {
    return this.opdrachtenNow();
  }

  /** Current content of a file as text, or null. */
  peek(relPath: string): string | null {
    return this.readText(relPath);
  }

  /** As the shell's `visible_changes`: only what the login may hear of, without one too. */
  private emit(batch: DataChange[]): void {
    const changes = batch.filter((c) => this.rights.maySeeChange(c));
    if (!changes.length) return;
    for (const cb of this.dataListeners) cb(changes);
  }

  // ── JSON storage ──────────────────────────────────────────────────────────

  async readJson(relPath: string): Promise<Json | null> {
    this.record('readJson', [relPath]);
    this.rights.refuseBerichten(relPath);
    // As the shell: by the path alone first (also for an unreadable file), then by the content.
    this.rights.refuseRead(relPath, null);
    const bytes = this.files.get(relPath);
    if (!bytes) return null;
    const data = (await this.parsed(relPath, bytes)).data;
    this.rights.refuseRead(relPath, data);
    return outgoing(relPath, data);
  }

  /** The parsed file and its hash; unparsable: `corrupt_json` with the hash (review 4a m4). */
  private async parsed(relPath: string, bytes: Uint8Array): Promise<{ data: Json; hash: string }> {
    const hash = await sha1(bytes);
    try {
      return { data: JSON.parse(decoder.decode(bytes)), hash };
    } catch (e) {
      throw backendError('corrupt_json', (e as Error).message, { path: relPath, found: hash });
    }
  }

  async readJsonVersioned(relPath: string): Promise<{ data: Json; hash: string | null }> {
    this.record('readJsonVersioned', [relPath]);
    this.rights.refuseBerichten(relPath);
    this.rights.refuseRead(relPath, null);
    const bytes = this.files.get(relPath);
    if (!bytes) return { data: null, hash: null };
    const read = await this.parsed(relPath, bytes);
    this.rights.refuseRead(relPath, read.data);
    return { data: outgoing(relPath, read.data), hash: read.hash };
  }

  async writeJson(
    relPath: string,
    data: Json,
    opts: { cas?: boolean; expectedHash?: string | null } = {},
  ): Promise<string> {
    this.record('writeJson', [relPath, data, opts]);
    if (this.writeDelayMs) await new Promise((res) => setTimeout(res, this.writeDelayMs));
    const hook = this.writeHooks.findIndex((h) => relPath.includes(h.pathPart));
    if (hook >= 0) this.writeHooks.splice(hook, 1)[0]!.run();
    const fault = this.faultFor('writeJson', [relPath]);
    if (fault) throw faultError(fault, [relPath]);
    data = this.withStoredPinFields(relPath, data);
    this.refuseWrite(relPath, data);
    if (opts.cas) {
      const current = this.files.get(relPath);
      const currentHash = current ? await sha1(current) : null;
      const conflict = () => backendError('conflict', `conflict on ${relPath}`, { path: relPath });
      if (currentHash !== (opts.expectedHash ?? null)) throw conflict();
      // The hash is async: a write that landed meanwhile is a conflict too (the
      // reference compares and writes in one synchronous handler).
      if (this.files.get(relPath) !== current) throw conflict();
    }
    const raise = this.raisesPoVersion(relPath, data);
    if (raise) this.raiseMinAppVersion(raise);
    const bytes = encoder.encode(JSON.stringify(data, null, 2) + '\n'); // C13
    this.putFile(relPath, bytes);
    return sha1(bytes);
  }

  /**
   * The core's refusals of a write (`next`) or delete (null): read-only or a gast, a rubric in
   * use (`invalid_argument`), the rights (`forbidden`), the edit locks (`edit_locked`).
   */
  private refuseWrite(relPath: string, next: Json | null): void {
    if (this.readOnly() || this.guestRefuses(relPath))
      throw backendError('read_only', 'read-only', {
        found: this.guest ? 'gast' : this.readOnly(),
      });
    const rubric =
      next === null ? this.rubricDeleteGuard(relPath) : this.rubricGuard(relPath, next);
    if (rubric) throw backendError('invalid_argument', rubric);
    const forbidden = this.rights.writeGuard(relPath, next);
    if (forbidden) throw backendError('forbidden', forbidden);
    const problem = relPath === 'school.json' && instellingProblem(this.lockFiles(), next);
    if (problem) throw backendError('invalid_argument', problem);
    const locked = lockGuard(this.lockFiles(), relPath, next);
    if (locked) throw backendError('edit_locked', locked, { path: relPath });
    this.refuseLastAdmin(relPath, next);
  }

  /**
   * As `auth::admins::guard_write` (M2 decision 33), for every write of a user file, the PIN
   * flows too. As the rights, the mock lets a write without a login through (test seeding).
   */
  private refuseLastAdmin(relPath: string, next: unknown): void {
    if (!this.authSession || !USER_PATH.test(relPath)) return;
    let old: unknown;
    try {
      old = JSON.parse(this.readText(relPath) ?? 'null');
    } catch {
      return;
    }
    const refusal = lastAdminRefusal(relPath, old, next, this.jsonFilesIn('gebruikers'));
    if (refusal) throw backendError('edit_locked', refusal, { path: relPath });
  }

  /** As maatwerk-core::rubrics::guard_delete: a rubric a PO uses stays. */
  private rubricDeleteGuard(relPath: string): string | null {
    const rubricId = /^rubrics\/([^/]+)\.json$/.exec(relPath)?.[1];
    const uses = rubricId ? (this.rubricUses()[rubricId]?.length ?? 0) : 0;
    if (uses === 0) return null;
    const what = uses === 1 ? 'PO' : "PO's";
    return `Deze rubric is in gebruik bij ${uses} ${what} en kan niet verwijderd worden`;
  }

  async listYears(): Promise<string[]> {
    this.record('listYears', []);
    return this.list('')
      .filter((name) => /^\d{4}-\d{4}$/.test(name) && this.dirs.has(name))
      .sort()
      .reverse();
  }

  async ensureYear(year: string): Promise<string> {
    this.record('ensureYear', [year]);
    this.rights.requireLogin();
    this.mkdir(`${year}/exams`);
    this.mkdir(`${year}/groups`);
    for (const sectie of this.rights.sectieKeys()) this.mkdir(`${year}/scores/${sectie}`);
    return `${MOCK_DATA_DIR}\\${year}`;
  }

  async readAllJson(dirRelPath: string): Promise<Json[]> {
    this.record('readAllJson', [dirRelPath]);
    this.rights.refuseBerichten(dirRelPath);
    return this.jsonFilesIn(dirRelPath)
      .filter((f) => this.rights.mayRead(`${dirRelPath}/${f.name}`, f.data))
      .map((f) => outgoing(`${dirRelPath}/${f.name}`, f.data));
  }

  async readJsonDir(dirRelPath: string): Promise<{ name: string; data: Json }[]> {
    this.record('readJsonDir', [dirRelPath]);
    this.rights.refuseBerichten(dirRelPath);
    return this.jsonFilesIn(dirRelPath)
      .filter((f) => this.rights.mayRead(`${dirRelPath}/${f.name}`, f.data))
      .map((f) => ({
        name: f.name,
        data: outgoing(`${dirRelPath}/${f.name}`, f.data),
      }));
  }

  /**
   * As `rights::with_stored_pin_fields`: a user write keeps the stored PIN fields. As the
   * rights, the mock lets a write without a login through unchanged (test seeding).
   */
  private withStoredPinFields(relPath: string, data: Json): Json {
    if (!this.authSession) return data;
    if (!USER_PATH.test(relPath) || !data || typeof data !== 'object' || Array.isArray(data))
      return data;
    const next = { ...(data as Record<string, unknown>) };
    delete next.hasPin;
    delete next.hasTemporaryPin;
    for (const f of PIN_USER_FIELDS) delete next[f];
    try {
      const old = JSON.parse(this.readText(relPath) ?? 'null') as Record<string, unknown> | null;
      for (const f of PIN_USER_FIELDS) if (old && f in old) next[f] = old[f];
    } catch {
      // unreadable: the write is refused further on, as in the core
    }
    return next as Json;
  }

  /** What the edit-lock guard reads (`mock-locks.ts`). */
  private lockFiles(): LockFiles {
    const parse = (rel: string): unknown => {
      const t = this.readText(rel);
      if (t === null) return null;
      try {
        return JSON.parse(t) as unknown;
      } catch {
        return null;
      }
    };
    return {
      json: parse,
      dir: (d) => this.jsonFilesIn(d),
      folders: (d) => this.list(d).filter((n) => this.dirs.has(`${d}/${n}`)),
      years: () => this.list('').filter((n) => /^\d{4}-\d{4}$/.test(n)),
      opdrachten: () =>
        this.list('opdrachten')
          .map((id) => parse(`opdrachten/${id}/opdracht.json`))
          .filter((o) => o !== null),
    };
  }

  private jsonFilesIn(dirRelPath: string): { name: string; data: Json }[] {
    const out: { name: string; data: Json }[] = [];
    for (const name of this.list(dirRelPath)) {
      if (!name.endsWith('.json')) continue;
      const text = this.readText(`${dirRelPath}/${name}`);
      if (text === null) continue; // a directory
      try {
        const data = JSON.parse(text);
        if (data !== null) out.push({ name, data });
      } catch {
        // skipped silently, as the reference does
      }
    }
    return out;
  }

  async readOpdrachten(): Promise<Json[]> {
    this.record('readOpdrachten', []);
    return this.opdrachtenNow().filter((o) =>
      this.rights.mayRead(`opdrachten/${(o as { id?: string }).id ?? ''}/opdracht.json`, o),
    );
  }

  /** Every parsed `opdracht.json` (no call recorded). */
  private opdrachtenNow(): Json[] {
    const out: Json[] = [];
    for (const id of this.list('opdrachten')) {
      const text = this.readText(`opdrachten/${id}/opdracht.json`);
      if (text === null) continue;
      try {
        const data = JSON.parse(text);
        if (data !== null) out.push(data);
      } catch {
        // skipped, as readAllJson does
      }
    }
    return out;
  }

  async deleteFile(relPath: string): Promise<void> {
    this.record('deleteFile', [relPath]);
    this.refuseWrite(relPath, null);
    this.files.delete(relPath);
  }

  async getDataDir(): Promise<string> {
    this.record('getDataDir', []);
    return MOCK_DATA_DIR;
  }

  // ── Text files ────────────────────────────────────────────────────────────

  async readTextFileVersioned(relPath: string): Promise<{ text: string; hash: string } | null> {
    this.record('readTextFileVersioned', [relPath]);
    this.rights.refuseBerichten(relPath);
    this.rights.refuseText(relPath);
    const slow = this.slowRead;
    if (slow && relPath.includes(slow.pathPart)) await new Promise((r) => setTimeout(r, slow.ms));
    const bytes = this.files.get(relPath);
    return bytes ? { text: decoder.decode(bytes), hash: await sha1(bytes) } : null;
  }

  async writeTextFile(
    relPath: string,
    content: string,
    expectedHash?: string | null,
  ): Promise<string> {
    this.record('writeTextFile', [relPath, content, expectedHash]);
    this.refuseIfReadOnly();
    if (!/^opdrachten\/[\w-]+\/[^/]+\.typ$/i.test(relPath))
      throw backendError('invalid_path', `invalid path ${JSON.stringify(relPath)}`);
    this.rights.refuseOpdrachtFolder(relPath.split('/')[1]!);
    // Like the app: no blind writes (review 1.0 n32).
    if (expectedHash == null)
      throw backendError(
        'invalid_argument',
        `Niet opgeslagen: ${relPath} werd zonder versiecontrole geschreven.`,
      );
    const conflict = () => backendError('conflict', `conflict on ${relPath}`, { path: relPath });
    if (expectedHash === '') {
      if (this.files.has(relPath)) throw conflict();
    } else if (expectedHash) {
      const current = this.files.get(relPath);
      if (!current || (await sha1(current)) !== expectedHash) throw conflict();
    }
    const bytes = encoder.encode(content);
    this.putFile(relPath, bytes);
    return sha1(bytes);
  }

  /** A colleague's save of a text file arriving through OneDrive. */
  externalWriteText(relPath: string, content: string): void {
    const kind = this.files.has(relPath) ? 'changed' : 'added';
    this.putFile(relPath, encoder.encode(content));
    this.emit([{ relPath, kind, meta: null }]);
  }

  async createOpdrachtFolder(opdrachtId: string): Promise<void> {
    this.record('createOpdrachtFolder', [opdrachtId]);
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtFolder(opdrachtId);
    this.fillOpdrachtFolder(opdrachtId);
  }

  private fillOpdrachtFolder(opdrachtId: string): void {
    const files: [string, string][] = [
      ['main.typ', MAIN_TYP],
      ['lib.typ', LIB_TYP],
      ['opdracht.typ', BASE_ASSIGNMENT],
    ];
    for (const [name, text] of files) {
      const rel = `opdrachten/${opdrachtId}/${name}`;
      if (!this.files.has(rel)) this.putFile(rel, encoder.encode(text));
    }
  }

  // ── Opdracht images ───────────────────────────────────────────────────────

  async listOpdrachtImages(opdrachtId: string): Promise<OpdrachtImage[]> {
    this.record('listOpdrachtImages', [opdrachtId]);
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtRead(opdrachtId);
    const dir = `opdrachten/${opdrachtId}/images`;
    return this.list(dir)
      .filter((f) => IMAGE_EXTS.includes(extOf(f)) && this.files.has(`${dir}/${f}`))
      .sort((a, b) => a.localeCompare(b, 'nl'))
      .map((f) => {
        const ext = extOf(f);
        const bytes = this.files.get(`${dir}/${f}`)!;
        const thumb =
          ext === 'svg' ? null : `data:${MIME[ext] ?? 'image/jpeg'};base64,${toBase64(bytes)}`;
        return { file: `images/${f}`, name: stem(f), thumb };
      });
  }

  private storeImage(
    opdrachtId: string,
    rawName: string,
    rawExt: string,
    bytes: Uint8Array,
    overwrite?: boolean,
  ): ImageStored {
    const name = cleanImageName(rawName);
    if (!name) return { status: 'rejected', message: 'Geef de afbeelding een naam.' };
    const ext = String(rawExt).toLowerCase();
    if (!IMAGE_EXTS.includes(ext))
      return { status: 'rejected', message: `Bestandstype .${ext} wordt niet ondersteund.` };
    checkOpdrachtId(opdrachtId);
    const dir = `opdrachten/${opdrachtId}/images`;
    this.mkdir(dir);
    const existing = this.list(dir).filter((f) => stem(f) === name);
    if (existing.length && !overwrite) return { status: 'exists', name };
    // As the core: the new file first, then the others of the same name (review 1.0 m10).
    const file = `${name}.${ext}`;
    this.putFile(`${dir}/${file}`, bytes);
    for (const f of existing) if (f !== file) this.files.delete(`${dir}/${f}`);
    return { status: 'saved', file: `images/${file}`, name };
  }

  async saveOpdrachtImage(
    opdrachtId: string,
    name: string,
    ext: string,
    base64: string,
    overwrite?: boolean,
  ): Promise<ImageStored> {
    this.record('saveOpdrachtImage', [opdrachtId, name, ext, '<base64>', overwrite]);
    this.refuseIfReadOnly();
    this.rights.refuseOpdrachtFolder(opdrachtId);
    return this.storeImage(opdrachtId, name, ext, fromBase64(base64), overwrite);
  }

  async pickImageFile(): Promise<{ token: string; name: string; ext: string } | null> {
    this.record('pickImageFile', []);
    return null; // the mock has no file dialog: behaves like "cancelled"
  }

  async importOpdrachtImage(
    opdrachtId: string,
    token: string,
    name: string,
    overwrite?: boolean,
  ): Promise<ImageStored> {
    this.record('importOpdrachtImage', [opdrachtId, token, name, overwrite]);
    return { status: 'rejected', message: 'Kies de afbeelding opnieuw.' };
  }

  async readClipboardImage(): Promise<string | null> {
    this.record('readClipboardImage', []);
    return null;
  }

  async copyOpdrachtFolder(fromId: string, toId: string): Promise<void> {
    this.record('copyOpdrachtFolder', [fromId, toId]);
    checkOpdrachtId(fromId);
    checkOpdrachtId(toId);
    this.rights.refuseOpdrachtRead(fromId);
    this.rights.refuseOpdrachtFolder(toId);
    const from = `opdrachten/${fromId}/`;
    for (const [path, bytes] of [...this.files]) {
      if (!path.startsWith(from) || path === `${from}opdracht.json`) continue;
      this.putFile(`opdrachten/${toId}/${path.slice(from.length)}`, bytes);
    }
    // Like the app: whatever the source lacked comes from the templates.
    this.fillOpdrachtFolder(toId);
  }

  /** As `versies::add_version` (step 52): a full copy as the next version of the group. */
  async addOpdrachtVersion(id: string): Promise<Json> {
    this.record('addOpdrachtVersion', [id]);
    checkOpdrachtId(id);
    this.rights.refuseOpdrachtFolder(id);
    const rel = `opdrachten/${id}/opdracht.json`;
    const text = this.readText(rel);
    if (text === null) throw backendError('invalid_argument', 'Opdracht niet gevonden.');
    const source = JSON.parse(text) as Versioned & Record<string, unknown>;
    const problem = versieProblem(source);
    if (problem) throw backendError('invalid_argument', problem);
    const all = this.opdrachtenNow() as unknown as Versioned[];
    const letter = addLetter(all, source);
    if (!letter)
      throw backendError(
        'invalid_argument',
        'Deze groep heeft al een Versie Z; er kan geen versie meer bij.',
      );
    let group = groupOf(source);
    if (!group) {
      group = id;
      const joined = { ...source, versie: letterOf(source) ?? 'A', versieGroep: id };
      this.refuseWrite(rel, joined as unknown as Json);
      this.putStamped(rel, joined, source);
    }
    let n = Date.now();
    while (this.readText(`opdrachten/opdracht_${n}/opdracht.json`) !== null) n += 1;
    const newId = `opdracht_${n}`;
    const copy: Record<string, unknown> = {
      ...source,
      id: newId,
      versie: letter,
      versieGroep: group,
    };
    delete copy._meta;
    const newRel = `opdrachten/${newId}/opdracht.json`;
    this.refuseWrite(newRel, copy as Json);
    const saved = this.putStamped(newRel, copy, null);
    await this.copyOpdrachtFolder(id, newId);
    return saved;
  }

  /** Writes `data` with its `_meta` stamped, as the core's own writes (raises minAppVersion). */
  private putStamped(rel: string, data: Record<string, unknown>, onDisk: unknown): Json {
    const saved = stampMeta({ ...data }, onDisk as { _meta?: never }, this.authSession);
    const raise = this.raisesPoVersion(rel, saved as unknown as Json);
    if (raise) this.raiseMinAppVersion(raise);
    this.putFile(rel, encoder.encode(JSON.stringify(saved, null, 2) + '\n'));
    return saved as unknown as Json;
  }

  async deleteOpdrachtFolder(opdrachtId: string): Promise<void> {
    this.record('deleteOpdrachtFolder', [opdrachtId]);
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtFolder(opdrachtId);
    const dir = `opdrachten/${opdrachtId}`;
    for (const path of [...this.files.keys()])
      if (path.startsWith(`${dir}/`)) this.files.delete(path);
    for (const d of [...this.dirs]) if (d === dir || d.startsWith(`${dir}/`)) this.dirs.delete(d);
  }

  // ── Presence, session, photos ─────────────────────────────────────────────

  private writePresence(userId: string, state: Record<string, unknown>): void {
    this.putFile(`aanwezigheid/${userId}.json`, encoder.encode(JSON.stringify(state, null, 2)));
  }

  async updatePresence(userId: string | null, state?: Record<string, unknown>): Promise<void> {
    this.record('updatePresence', [userId, state]);
    // As the shell: a gast writes only its own presence file (review 35-36 n2).
    if (this.guest && userId && userId !== this.authSession)
      throw backendError('read_only', 'Een gast kan niets wijzigen.', { found: 'gast' });
    // Anyone else too, after a login (step 55a.3).
    if (this.authSession && userId && userId !== this.authSession)
      throw backendError('forbidden', 'Je werkt alleen je eigen aanwezigheid bij.');
    if (this.presence && this.presence.userId !== userId) {
      this.writePresence(this.presence.userId, {
        ...this.presence.state,
        online: false,
        scoreModal: null,
        heartbeatAt: new Date().toISOString(),
      });
      this.presence = null;
    }
    if (!userId) return;
    this.presence = { userId, state: state ?? {} };
    this.writePresence(userId, state ?? {});
  }

  async readLocalSession(): Promise<Record<string, unknown> | null> {
    this.record('readLocalSession', []);
    return this.session ? structuredClone(this.session) : null;
  }

  async writeLocalSession(data: Record<string, unknown>): Promise<void> {
    this.record('writeLocalSession', [data]);
    this.session = structuredClone(data);
  }

  async readPhotoAsDataUrl(relPath: string): Promise<string | null> {
    this.record('readPhotoAsDataUrl', [relPath]);
    this.rights.refuseBerichten(relPath);
    const bytes = this.files.get(relPath);
    if (!bytes) return null;
    return `data:${MIME[extOf(relPath)] ?? 'image/jpeg'};base64,${toBase64(bytes)}`;
  }

  async savePhoto(relPath: string, base64Data: string): Promise<void> {
    this.record('savePhoto', [relPath, '<base64>']);
    this.refuseWrite(relPath, null);
    this.putFile(relPath, fromBase64(base64Data));
  }

  // ── Typst (canned output) ─────────────────────────────────────────────────

  /** Typst warnings the next renders return (tests). */
  private renderWarnings: string[] = [];

  useRenderWarnings(warnings: string[]): void {
    this.renderWarnings = [...warnings];
  }

  /** Puts `bytes` behind a PDF path a render returned (the demo's pre-renders, M1.1h). */
  replacePdf(pdfPath: string, bytes: Uint8Array): void {
    this.pdfs.set(pdfPath, bytes);
    const old = this.pdfUrls.get(pdfPath);
    if (old) URL.revokeObjectURL(old);
    this.pdfUrls.delete(pdfPath);
  }

  private storePdf(name: string, pages: string[][]): string {
    const pdfPath = `C:\\Maatwerk-mock\\temp\\${name}`;
    this.pdfs.set(pdfPath, cannedPdf(pages));
    const old = this.pdfUrls.get(pdfPath);
    if (old) URL.revokeObjectURL(old);
    this.pdfUrls.delete(pdfPath);
    return pdfPath;
  }

  async renderRapportPdf(
    examId: string,
    students: unknown[],
    examInfo: Record<string, unknown>,
  ): Promise<RenderedPdf> {
    this.record('renderRapportPdf', [examId, students, examInfo]);
    this.rights.requireLogin();
    const title = String(examInfo?.name ?? examId); // payload field is name (domain/rapport.ts)
    const pages = students.map((s, i) => {
      const name = (s as { name?: unknown })?.name;
      return ['Rapport (mock)', title, typeof name === 'string' ? name : `Leerling ${i + 1}`];
    });
    return {
      pdfPath: this.storePdf('rapport_preview.pdf', pages.length ? pages : [['Rapport (mock)']]),
      warnings: [...this.renderWarnings],
    };
  }

  async renderPoRapportPdf(
    examId: string,
    students: unknown[],
    poInfo: Record<string, unknown>,
  ): Promise<RenderedPdf> {
    this.record('renderPoRapportPdf', [examId, students, poInfo]);
    this.rights.requireLogin();
    const title = String(poInfo?.name ?? examId);
    const pages = students.map((s, i) => {
      const name = (s as { name?: unknown })?.name;
      return ['PO-rapport (mock)', title, typeof name === 'string' ? name : `Leerling ${i + 1}`];
    });
    return {
      pdfPath: this.storePdf('rapport_preview.pdf', pages.length ? pages : [['PO-rapport (mock)']]),
      warnings: [...this.renderWarnings],
    };
  }

  async renderRubricPdf(rubricInfo: Record<string, unknown>): Promise<RenderedPdf> {
    this.record('renderRubricPdf', [rubricInfo]);
    this.rights.requireLogin();
    return {
      pdfPath: this.storePdf('rubric_preview.pdf', [
        ['Rubric (mock)', String(rubricInfo?.name ?? '')],
      ]),
      warnings: [...this.renderWarnings],
    };
  }

  async renderRubricSvg(rubricInfo: Record<string, unknown>): Promise<RenderedSvg> {
    this.record('renderRubricSvg', [rubricInfo]);
    this.rights.requireLogin();
    const name = String(rubricInfo?.name ?? '').replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
    );
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="595pt" height="842pt" viewBox="0 0 595 842">' +
      '<rect width="595" height="842" fill="#fff"/>' +
      `<text x="72" y="96" font-size="20">Rubric ${name} (mock)</text></svg>`;
    return { pages: [svg], warnings: [...this.renderWarnings] };
  }

  async renderAssignmentSvg(
    opdrachtId: string,
    title: string,
    previewContent?: string,
  ): Promise<RenderedSvg> {
    this.record('renderAssignmentSvg', [opdrachtId, title, previewContent]);
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtRead(opdrachtId);
    const lines = (previewContent ?? '').split('\n').length;
    const escape = (s: string) =>
      s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="595pt" height="842pt" viewBox="0 0 595 842">' +
      '<rect width="595" height="842" fill="#fff"/>' +
      `<text x="72" y="96" font-size="20">${escape(title)} (mock)</text>` +
      `<text x="72" y="130" font-size="12">${escape(opdrachtId)}: ${lines} regels</text></svg>`;
    return { pages: [svg], warnings: [] };
  }

  async renderAssignmentBatch(jobs: BatchJob[], opts: BatchOptions = {}): Promise<RenderedBatch> {
    this.record('renderAssignmentBatch', [jobs, opts]);
    const invalid = (message: string) => backendError('invalid_argument', message);
    if (!Array.isArray(jobs) || jobs.length === 0) throw invalid('Er is niets om te genereren.');
    const outputName = opts.outputName ?? 'opdrachten.pdf';
    if (jobs.some((j) => !/^[\w-]+$/.test(String(j.opdrachtId))))
      throw invalid('Ongeldige opdracht.');
    if (baseName(outputName) !== outputName || outputName.includes('\\'))
      throw invalid(`Ongeldige bestandsnaam: ${outputName}`);
    for (const j of jobs) this.rights.refuseOpdrachtRead(j.opdrachtId);
    // T23's text (maatwerk_core::typst_svc::batch): every failed opdracht once, in job order.
    const failed = [
      ...new Set(
        jobs
          .filter((j) => this.batchFailures.includes(j.opdrachtId))
          .map((j) => j.label ?? j.opdrachtId),
      ),
    ];
    if (failed.length) {
      const sep = '\n\n────────\n\n';
      const parts = failed.map(
        (l) => `Fout in opdracht "${l}":\n\nerror: unknown variable: oeps\n  ┌─ opdracht.typ:3:1`,
      );
      throw backendError(
        'typst',
        parts.length === 1
          ? parts[0]!
          : `${parts.length} opdrachten bevatten een fout.${sep}${parts.join(sep)}`,
      );
    }
    const total = jobs.length;
    for (const cb of this.progressListeners) cb({ done: 0, total });
    const pages: string[][] = [];
    for (const [i, job] of jobs.entries()) {
      pages.push([
        job.header?.title ?? job.label ?? job.opdrachtId,
        job.header?.student ?? '',
        job.mode === 'answers' ? 'Antwoorden' : 'Opdracht',
      ]);
      for (const cb of this.progressListeners) cb({ done: i + 1, total });
    }
    return {
      pdfPath: this.storePdf(outputName, pages),
      pages: pages.length,
      warnings: [...this.renderWarnings],
    };
  }

  // ── Shell ─────────────────────────────────────────────────────────────────

  async openPath(target: string): Promise<void> {
    this.record('openPath', [target]);
    this.rights.requireLogin();
  }

  async openDataFolder(relPath: string): Promise<void> {
    this.record('openDataFolder', [relPath]);
    this.rights.requireAdmin();
    // As maatwerk-core::outputs::openable_folder: folders inside the data folder only.
    if (relPath.split('/').includes('..') || /^([a-z]:|\/)/i.test(relPath))
      throw backendError('invalid_path', 'Ongeldig pad.');
  }

  async printPdf(pdfPath: string, name: PrintName): Promise<string> {
    this.record('printPdf', [pdfPath, name]);
    this.rights.requireLogin();
    this.refuseIfReadOnly();
    const bytes = this.pdfs.get(pdfPath);
    if (!bytes) throw backendError('not_found', `not found: ${pdfPath}`);
    const parts = [name.soort, name.vak, name.groep, name.toets].filter((p) => p.trim());
    const relPath = `rapporten/${name.schooljaar}/2026-01-01 0000 ${parts.join(' ')}.pdf`;
    this.putFile(relPath, bytes);
    return relPath;
  }

  async setWatchYear(year: string | null): Promise<void> {
    this.record('setWatchYear', [year]);
  }

  /** The migration at start; `setMigration` changes it. */
  migration: MigrationStatus = {
    state: 'geen',
    step: null,
    done: 0,
    total: 0,
    by: null,
    errors: [],
    begun: false,
    report: null,
    dataDir: MOCK_DATA_DIR,
  };
  private migrationListeners = new Set<(s: MigrationStatus) => void>();

  setMigration(change: Partial<MigrationStatus>): void {
    this.migration = { ...this.migration, ...change };
    for (const cb of [...this.migrationListeners]) cb(structuredClone(this.migration));
  }

  onMigrationChanged(cb: (status: MigrationStatus) => void): Unsubscribe {
    this.migrationListeners.add(cb);
    return () => this.migrationListeners.delete(cb);
  }

  async migrationStatus(): Promise<MigrationStatus> {
    this.record('migrationStatus', []);
    return structuredClone(this.migration);
  }

  /** The core reads it from the state file; here it is the report `setMigration` gave. */
  async migrationReport(): Promise<MigrationStatus['report']> {
    this.record('migrationReport', []);
    this.rights.requireAdmin();
    return structuredClone(this.migration.report);
  }

  private requireFailedMigration(): void {
    if (this.migration.state !== 'fout')
      throw backendError('forbidden', 'Dit kan alleen als het bijwerken niet is gelukt.');
  }

  async migrationCheck(): Promise<DataCheck> {
    this.record('migrationCheck', []);
    this.requireFailedMigration();
    return structuredClone(this.dataCheck);
  }

  async migrationOpenFolder(): Promise<void> {
    this.record('migrationOpenFolder', []);
    this.requireFailedMigration();
  }

  async closeApp(): Promise<void> {
    this.record('closeApp', []);
  }

  async dataFolderStatus(): Promise<DataFolderStatus> {
    this.record('dataFolderStatus', []);
    // As the backend: every command waits until the folder is migrated.
    const running = () => this.migration.state === 'bezig' || this.migration.state === 'wachten';
    if (running())
      await new Promise<void>((resolve) => {
        const stop = this.onMigrationChanged(() => {
          if (running()) return;
          stop();
          resolve();
        });
      });
    const status = structuredClone(this.folderStatus);
    if (!status.error) status.readOnly = this.readOnly();
    return status;
  }

  /** Rejects like a backend command refused with `read_only`. */
  private refuseIfReadOnly(): void {
    if (this.readOnly()) throw backendError('read_only', 'read-only', { found: this.readOnly() });
    if (this.guest) throw backendError('read_only', 'gast', { found: 'gast' });
  }

  /** `minAppVersion` of the mock `school.json` when it is newer than the app (as the backend). */
  private readOnly(): string | null {
    const text = this.readText('school.json');
    if (text === null) return null;
    try {
      return requiredVersion(JSON.parse(text), this.folderStatus.appVersion);
    } catch {
      return null;
    }
  }

  async restartApp(): Promise<void> {
    this.record('restartApp', []);
  }

  /** What `keyFileCopy` reports; tests set it. */
  keyCopy: string | null = null;

  async keyFileCopy(): Promise<string | null> {
    this.record('keyFileCopy', []);
    return this.keyCopy;
  }

  async restoreKeyFile(): Promise<string> {
    this.record('restoreKeyFile', []);
    if (!this.keyCopy) throw backendError('key_file', 'no copy');
    return this.keyCopy;
  }

  async chooseDataFolder(): Promise<ChosenFolder | null> {
    this.record('chooseDataFolder', []);
    this.pendingEmpty = null;
    const picked = this.pickedFolder;
    if (picked === null) return null;
    if (typeof picked === 'string') return { dir: picked, empty: false };
    if ('refused' in picked) throw backendError('invalid_argument', picked.refused);
    this.pendingEmpty = picked.empty;
    return { dir: picked.empty, empty: true };
  }

  async startNewDataFolder(): Promise<string> {
    this.record('startNewDataFolder', []);
    const dir = this.pendingEmpty;
    this.pendingEmpty = null;
    if (dir === null) throw backendError('invalid_argument', 'Kies eerst een lege map.');
    return dir;
  }

  async problemInfo(): Promise<ProblemInfo> {
    this.record('problemInfo', []);
    return { logDir: MOCK_LOG_DIR, version: '0.0.0-mock' };
  }

  async openLogFolder(): Promise<void> {
    this.record('openLogFolder', []);
  }

  /** Logged UI errors, for tests. */
  uiErrors: string[] = [];

  async logUiError(message: string): Promise<void> {
    this.record('logUiError', [message]);
    this.uiErrors.push(message);
  }

  async vakNumbers(year: string, vak: string): Promise<VakNumbers> {
    this.record('vakNumbers', [year, vak]);
    this.rights.requireVak(vak);
    // As the core: at most 64 bytes of UTF-8, not 64 characters (review 38 m2).
    const plain = /^[\p{L}\p{N}_-]+$/u.test(vak) && new TextEncoder().encode(vak).length <= 64;
    if (!/^\d{4}-\d{4}$/.test(year) || !plain)
      throw backendError('invalid_argument', `Geen geldig schooljaar of vak: ${year}, ${vak}.`);
    const read = (rel: string): unknown => {
      const text = this.readText(rel);
      if (text === null) return null;
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    };
    const files = {
      read,
      readAll: (dir: string) => this.jsonFilesIn(dir),
      years: () =>
        this.list('')
          .filter((n) => /^\d{4}-\d{4}$/.test(n))
          .sort()
          .reverse(),
    };
    // The core computes these off the page's thread; the mock gives the page back every 40 ms
    // or so (M1.1h), so the screens show their placeholders and stay usable meanwhile.
    let last = performance.now();
    const pause = async () => {
      if (performance.now() - last < 40) return;
      await new Promise((r) => setTimeout(r, 0));
      last = performance.now();
    };
    return vakNumbersInSteps(files, year, vak, readFormats(read('instellingen.json')), pause);
  }

  /** As `data::observatie_usage` (decision 217): scopes of every vak, after a login. */
  async observatieUsage(): Promise<ObsUsage> {
    this.record('observatieUsage', []);
    this.rights.requireLogin();
    const years = this.list('').filter((n) => /^\d{4}-\d{4}$/.test(n));
    const exams = years.flatMap((y) => this.jsonFilesIn(`${y}/exams`).map((f) => f.data));
    const rubrics = this.jsonFilesIn('rubrics').map((f) => f.data);
    return obsUsageOf(exams as never[], rubrics as never[]);
  }

  /** As `data::vak_catalogue`: Bijlage VI, no login needed. */
  async vakCatalogue(): Promise<VakCatalogue> {
    this.record('vakCatalogue', []);
    return vakCatalogue();
  }

  /** As `data::school_usage`: the admin's counts per vak and sectie. */
  async schoolUsage(): Promise<SchoolUsage> {
    this.record('schoolUsage', []);
    this.rights.requireAdmin();
    return schoolUsage(this.lockFiles());
  }

  /** As `eindtermen::eindtermen_catalogus`: shipped with the app, for any login. */
  async eindtermenCatalogus(vraag: EindtermenVraag): Promise<EindtermenCatalogus> {
    this.record('eindtermenCatalogus', [vraag]);
    this.rights.requireLogin();
    return eindtermen.catalogus(await eindtermen.eindtermenKennis(), this.lockFiles(), vraag);
  }

  /** `stand` with the CAS token of its file. */
  private async withHash<T extends { path: string }>(
    stand: T,
  ): Promise<Omit<T, 'path'> & { hash: string | null }> {
    const { path, ...rest } = stand;
    const bytes = this.files.get(path);
    return { ...rest, hash: bytes ? await sha1(bytes) : null };
  }

  /** As `wijzig::lijst`, for the sectie of the vak. */
  async eindtermenLijst(vraag: EindtermenVraag): Promise<LijstStand> {
    this.record('eindtermenLijst', [vraag]);
    this.rights.requireEindtermen(vraag.vak);
    return this.withHash(
      eindtermen.lijst(await eindtermen.eindtermenKennis(), this.lockFiles(), vraag),
    );
  }

  /** As `wijzig::leerlijn`, for the sectie of the vak. */
  async leerlijnLijst(vraag: EindtermenVraag, programma: string | null): Promise<LeerlijnStand> {
    this.record('leerlijnLijst', [vraag, programma]);
    this.rights.requireEindtermen(vraag.vak);
    const kennis = await eindtermen.eindtermenKennis();
    return this.withHash(eindtermen.leerlijn(kennis, this.lockFiles(), vraag, programma));
  }

  /** As `wijzig::gebruik_van`, for the sectie of the vak. */
  async eindtermenGebruik(vraag: EindtermenVraag): Promise<EindtermenGebruik> {
    this.record('eindtermenGebruik', [vraag]);
    this.rights.requireEindtermen(vraag.vak);
    return eindtermen.gebruikVan(await eindtermen.eindtermenKennis(), this.lockFiles(), vraag);
  }

  /** As `wijzig::plekken_van`, for the sectie of the vak. */
  async onderwerpPlekken(vraag: EindtermenVraag, onderwerp: string): Promise<OnderwerpPlekken> {
    this.record('onderwerpPlekken', [vraag, onderwerp]);
    this.rights.requireEindtermen(vraag.vak);
    return eindtermen.plekkenVan(
      await eindtermen.eindtermenKennis(),
      this.lockFiles(),
      vraag,
      onderwerp,
      (rel, value) => this.rights.mayRead(rel, value),
    );
  }

  /** As `wijzig::wijzig`: a write of the list, so its rights and `minAppVersion`. */
  async eindtermenWijzig(
    vraag: EindtermenVraag,
    actie: EindtermenActie,
  ): Promise<EindtermenGewijzigd> {
    this.record('eindtermenWijzig', [vraag, actie]);
    this.refuseIfReadOnly();
    this.rights.requireLogin();
    const kennis = await eindtermen.eindtermenKennis();
    const files = this.lockFiles();
    // The rights go by the vak alone.
    const refusal = this.rights.writeGuard(`eindtermen/${vraag.vak}_vwo.json`, {});
    if (refusal) throw backendError('forbidden', refusal);
    if (actie.soort === 'kopieer') this.rights.requireEindtermen(actie.vak);
    const verwijderd = eindtermen.wijzig(kennis, files, vraag, actie, (rel, value) => {
      const fault = this.faultFor('writeJson', [rel]);
      if (fault) throw faultError(fault, [rel]);
      this.putStamped(rel, value as Record<string, unknown>, files.json(rel));
    });
    return {
      stand: await this.withHash(eindtermen.lijst(kennis, files, vraag)),
      verwijderd,
    };
  }

  /** As `wijzig::namen`: names only, of opdrachten that the login may open. */
  async onderwerpNamen(opdrachten: string[]): Promise<OpdrachtOnderwerpen[]> {
    this.record('onderwerpNamen', [opdrachten]);
    this.rights.requireLogin();
    const files = this.lockFiles();
    const found = opdrachten.flatMap((id) => {
      checkOpdrachtId(id);
      const rel = `opdrachten/${id}/opdracht.json`;
      const data = files.json(rel);
      if (data === null) return [];
      try {
        this.rights.refuseRead(rel, data);
      } catch {
        return [];
      }
      return [{ id, data }];
    });
    return eindtermen.namen(await eindtermen.eindtermenKennis(), files, found);
  }

  /** As `maatwerk_core::renumber::plan` (M3 decision 90). */
  async renumberPlan(school: Json | null): Promise<HernummerPlan> {
    this.record('renumberPlan', [school]);
    return this.renumberDraft(school).plan;
  }

  /** As `maatwerk_core::renumber::apply`: the school first, then the exams one by one. */
  async renumberApply(school: Json | null, controle: string): Promise<HernummerUitkomst> {
    this.record('renumberApply', [school, controle]);
    this.refuseIfReadOnly();
    const { plan, writes } = this.renumberDraft(school);
    if (plan.controle !== controle) return { toegepast: false, plan };
    type Doc = { _meta?: { rev?: number } };
    const put = (rel: string, change: (disk: Doc) => object) => {
      const disk = JSON.parse(this.readText(rel) ?? '{}') as Doc;
      const saved = stampMeta(change(disk), disk as { _meta?: never }, this.authSession);
      this.putFile(rel, encoder.encode(JSON.stringify(saved, null, 2) + '\n'));
    };
    if (school)
      put('school.json', (disk) => {
        if ((disk._meta?.rev ?? 0) !== ((school as Doc)._meta?.rev ?? 0))
          throw backendError('conflict', 'conflict', { path: 'school.json' });
        return { ...(school as object) };
      });
    let failed = 0;
    for (const [rel, volgnummer] of writes) {
      // The core writes each file: an injected write failure applies here too.
      if (this.faultFor('writeJson', [rel])) failed++;
      else put(rel, (disk) => ({ ...disk, volgnummer }));
    }
    if (failed) {
      const next = this.renumberDraft(null).plan.toetsen.length
        ? 'Kies "Nummers herstellen" bij Combinatievakken / -groepen om het af te maken.'
        : 'Er staat geen nummer dubbel: je hoeft niets te herstellen.';
      throw backendError(
        'invalid_argument',
        `De wijziging is opgeslagen, maar ${failed} van de ${writes.length} toetsen hebben nog ` +
          `hun oude nummer. ${next}`,
      );
    }
    return { toegepast: true, plan };
  }

  private renumberDraft(school: Json | null) {
    this.rights.requireBestuurOrAdmin();
    const refusal = school === null ? null : this.rights.writeGuard('school.json', school);
    if (refusal) throw backendError('forbidden', refusal);
    const { role } = this.rights.requireLogin();
    const own = role === 'beheer' ? null : role.slice('bestuur:'.length);
    const draft = renumberDraft(this.lockFiles(), school, currentSchoolYear(), own);
    if (typeof draft === 'string')
      throw backendError('edit_locked', draft, { path: 'school.json' });
    return draft;
  }

  async rubricUsage(): Promise<Partial<Record<string, RubricUse[]>>> {
    this.record('rubricUsage', []);
    this.rights.requireLogin();
    return this.rubricUses((rel, exam) => this.rights.mayRead(rel, exam));
  }

  /** As `locks::save_exam_family`, without the family checks (the core tests them). */
  async saveExamFamily(year: string, exams: Json[]): Promise<Json[]> {
    this.record('saveExamFamily', [year, exams]);
    this.refuseIfReadOnly();
    // As `save_exam_family_as`: each member by the write rights.
    for (const exam of exams) {
      const rel = `${year}/exams/${String((exam as { id?: unknown }).id)}.json`;
      const refusal = this.rights.writeGuard(rel, exam);
      if (refusal) throw backendError('forbidden', refusal);
    }
    const ordered = [
      ...exams.filter((e) => (e as { parent_id?: string | null }).parent_id),
      ...exams.filter((e) => !(e as { parent_id?: string | null }).parent_id),
    ] as { id: string; _meta?: { rev?: number } }[];
    const out: Json[] = [];
    for (const exam of ordered) {
      const rel = `${year}/exams/${exam.id}.json`;
      // The core writes each file: an injected write failure applies here too.
      const fault = this.faultFor('writeJson', [rel]);
      if (fault) throw backendError('io', fault, { path: rel });
      const text = this.readText(rel);
      const onDisk = text === null ? null : (JSON.parse(text) as { _meta?: { rev?: number } });
      if (onDisk && (onDisk._meta?.rev ?? 0) !== (exam._meta?.rev ?? 0)) {
        throw backendError('conflict', 'conflict', { path: rel });
      }
      const saved = stampMeta({ ...exam }, onDisk as { _meta?: never }, this.authSession);
      this.putFile(rel, encoder.encode(JSON.stringify(saved, null, 2) + '\n'));
      out.push(saved as unknown as Json);
    }
    return out;
  }

  async examHasData(year: string, vak: string, examId: string): Promise<boolean> {
    this.record('examHasData', [year, vak, examId]);
    this.rights.requireVak(vak);
    return this.jsonFilesIn(`${year}/scores/${vak}`).some(({ data }) =>
      hasData(data as Record<string, unknown>, examId),
    );
  }

  async studentsWithData(year: string): Promise<string[]> {
    this.record('studentsWithData', [year]);
    this.rights.requireBestuurOrAdmin();
    const out = new Set<string>();
    for (const vak of this.list(`${year}/scores`)) {
      for (const { name, data } of this.jsonFilesIn(`${year}/scores/${vak}`)) {
        const rec = data as Record<string, unknown>;
        const exams = new Set(
          ['scores', 'overrides', 'observations', 'po'].flatMap((k) =>
            Object.keys((rec?.[k] as object | undefined) ?? {}),
          ),
        );
        if ([...exams].some((e) => hasData(rec, e))) out.add(name.replace(/\.json$/, ''));
      }
    }
    return [...out].sort();
  }

  /**
   * As `maatwerk_core::rubrics::usage`: exams with a `rubric_id`, newest year first; `keep` as
   * `usage_for`: only the exams the login reads.
   */
  private rubricUses(
    keep: (relPath: string, exam: Json) => boolean = () => true,
  ): Partial<Record<string, RubricUse[]>> {
    const out: Partial<Record<string, RubricUse[]>> = {};
    const years = this.list('')
      .filter((n) => /^\d{4}-\d{4}$/.test(n))
      .sort()
      .reverse();
    for (const year of years) {
      for (const { name, data } of this.jsonFilesIn(`${year}/exams`)) {
        if (!keep(`${year}/exams/${name}`, data)) continue;
        const exam = data as {
          id?: string;
          title?: string;
          rubric_id?: string;
          jaarlaag?: string | number;
          schoolsoort?: string[];
        } | null;
        if (!exam?.rubric_id) continue;
        (out[exam.rubric_id] ??= []).push({
          year,
          examId: exam.id ?? '',
          naam: exam.title ?? '',
          jaarlaag: exam.jaarlaag === undefined ? '' : String(exam.jaarlaag),
          schoolsoort: exam.schoolsoort ?? [],
        });
      }
    }
    return out;
  }

  /**
   * The `minAppVersion` this write raises to, as `rubrics::guard_write`: a rubric or a PO
   * observatie 0.12.0, a PO exam 0.13.0 (step 22), a score file with a PO's grading 0.14.0
   * (step 23), a total exam 0.40.0 (step 47), the new things of 1.5 and 1.6; null for anything else.
   */
  private raisesPoVersion(relPath: string, data: Json): string | null {
    if (needs16(relPath, data)) return BEOORDELING_MIN_APP_VERSION;
    if (eindtermen.needs15(relPath, data)) return eindtermen.EINDTERMEN_MIN_APP_VERSION;
    const versie = (data as { versie?: unknown } | null)?.versie;
    if (
      /^opdrachten\/[^/]+\/opdracht\.json$/i.test(relPath) &&
      versie !== undefined &&
      versie !== null
    )
      return VERSIES_MIN_APP_VERSION;
    const isExamPath = /^[^/]+\/exams\/[^/]+\.json$/i.test(relPath);
    if (isExamPath && isTotalExam(data)) return TOTAL_EXAM_MIN_APP_VERSION;
    const isPoObs =
      /^observaties\//i.test(relPath) &&
      Array.isArray((data as { toetstypes?: unknown })?.toetstypes) &&
      (data as { toetstypes: unknown[] }).toetstypes.includes('po');
    if (/^rubrics\/[^/]+\.json$/i.test(relPath) || isPoObs) return '0.12.0';
    const isPoExam =
      /^[^/]+\/exams\/[^/]+\.json$/i.test(relPath) && (data as { kind?: unknown })?.kind === 'po';
    if (isPoExam) return '0.13.0';
    const po = (data as { po?: unknown })?.po;
    const hasGrading =
      typeof po === 'object' && po !== null && !Array.isArray(po) && Object.keys(po).length > 0;
    return /^[^/]+\/scores\/[^/]+\/[^/]+\.json$/i.test(relPath) && hasGrading ? '0.14.0' : null;
  }

  /**
   * The core's write guard (`rubrics::guard_write`): a refusal message, or null. The caller raises
   * `minAppVersion` once the CAS has passed (review 21 m1).
   */
  private rubricGuard(relPath: string, data: Json): string | null {
    if (/^[^/]+\/exams\/[^/]+\.json$/i.test(relPath)) return totalExamProblem(data);
    // `versies::guard_opdracht_write` (step 52): a bad value or a letter taken in the group.
    const opdId = /^opdrachten\/([^/]+)\/opdracht\.json$/i.exec(relPath)?.[1];
    if (opdId && data && typeof data === 'object' && !Array.isArray(data)) {
      const o = { ...(data as object), id: opdId } as Versioned;
      return (
        versieProblem(o) ?? duplicateProblem(this.opdrachtenNow() as unknown as Versioned[], o)
      );
    }
    const id = /^rubrics\/([^/]+)\.json$/i.exec(relPath)?.[1];
    if (id) {
      const rubric = data as unknown as Rubric;
      if (rubric?.id !== id) return `Rubric niet opgeslagen: het id hoort ${id} te zijn`;
      const check = checkRubric(rubric);
      if (!check.valid) {
        const parts = [...check.errors];
        check.categories.forEach((c, i) => {
          if (c.errors.length) parts.push(`${rubric.categories[i]?.naam}: ${c.errors.join(' · ')}`);
        });
        return `Rubric niet opgeslagen: ${parts.join('; ')}`;
      }
      const old = this.readText(relPath);
      const n = this.rubricUses()[id]?.length ?? 0;
      if (old !== null && n > 0) {
        const locked = lockedChanges(JSON.parse(old) as Rubric, rubric);
        if (locked.length) {
          return (
            `Rubric niet opgeslagen: in gebruik bij ${n} ${n === 1 ? 'PO' : "PO's"}, ` +
            `dus maxima en soort liggen vast. ${locked.join('; ')}`
          );
        }
      }
    }
    return null;
  }

  /**
   * The demo's role picker (decision 25): logs in without a PIN, with the same role checks as
   * `verifyPin`. Only the demo build calls it.
   */
  async loginWithoutPin(userId: string, role: string): Promise<void> {
    this.record('loginWithoutPin', [userId, role]);
    this.login(userId, role);
  }

  /** The text files under `prefix`, without the session checks (the demo's set-up). */
  peekFiles(prefix: string): { path: string; text: string }[] {
    return [...this.files.keys()]
      .filter((p) => p.startsWith(prefix))
      .sort()
      .map((path) => ({ path, text: this.readText(path) ?? '' }));
  }

  private login(userId: string, role: string | undefined): void {
    const r = role ?? (this.rights.readUser(userId).isAdmin === true ? 'beheer' : 'docent');
    if (!this.rights.roleAllowed(userId, r)) {
      throw backendError(
        'forbidden',
        r === 'beheer'
          ? 'Alleen de beheerder mag dit.'
          : 'Je bent geen sectievoorzitter of sectiesecretaris (meer) van dit vak.',
      );
    }
    this.authSession = userId;
    this.authRole = r;
    if (!this.readOnly()) this.raiseMinAppVersion(RIGHTS_MIN_APP_VERSION);
  }

  private raiseMinAppVersion(min: string): void {
    const text = this.readText('school.json');
    if (text === null) return;
    const school = JSON.parse(text) as Record<string, unknown>;
    const current = typeof school.minAppVersion === 'string' ? school.minAppVersion : '';
    if (current && requiredVersion({ minAppVersion: min }, current) === null) return;
    school.minAppVersion = min;
    this.putFile('school.json', encoder.encode(JSON.stringify(school, null, 2) + '\n'));
  }

  async validateDataFolder(): Promise<DataCheck> {
    this.record('validateDataFolder', []);
    this.rights.requireAdmin();
    // `presence::tidy_report` (decision 180): problem files in aanwezigheid/ are deleted (not
    // in a read-only folder) and left out.
    const presence = (p: string) => /^aanwezigheid\/[^/]+$/.test(p);
    const writable = !this.readOnly();
    for (const i of this.dataCheck.issues)
      if (presence(i.path) && writable) this.files.delete(i.path);
    const check = structuredClone(this.dataCheck);
    check.issues = check.issues.filter((i) => !presence(i.path));
    return check;
  }

  async tamperedFiles(): Promise<string[]> {
    this.record('tamperedFiles', []);
    return this.rights.visibleUnreadable(this.tampered);
  }

  async acceptStamp(relPath: string): Promise<void> {
    this.record('acceptStamp', [relPath]);
    this.rights.requireAdmin();
    this.dataCheck.issues = this.dataCheck.issues.filter(
      (i) => !(i.kind === 'stamp' && i.path === relPath),
    );
  }

  // ── Accounts and snapshots (Step 7b) ──────────────────────────────────────

  private writeUser(userId: string, change: (u: UserRecord) => void): Value {
    this.refuseIfReadOnly();
    const onDisk = this.rights.readUser(userId);
    const next = structuredClone(onDisk);
    change(next);
    this.refuseLastAdmin(`gebruikers/${userId}.json`, next);
    const saved = stampMeta(next, onDisk as { _meta?: never }, this.authSession ?? userId);
    this.putFile(
      `gebruikers/${userId}.json`,
      encoder.encode(JSON.stringify(saved, null, 2) + '\n'),
    );
    // What the PIN commands return: without the PIN fields (step 55a.3).
    return publicUser(saved) as unknown as Value;
  }

  private throttled(key: string, ok: () => boolean): PinCheck {
    const now = Date.now();
    const f = this.pinFailures.get(key);
    const result = (outcome: PinCheck['outcome'], retryAfterMs = 0): PinCheck => ({
      outcome,
      retryAfterMs,
      user: null,
      recoveryCodes: null,
    });
    if (f && f.last + pinDelayMs(f.count) > now) {
      return result('wait', f.last + pinDelayMs(f.count) - now);
    }
    if (ok()) {
      this.pinFailures.delete(key);
      return result('ok');
    }
    const count = (f?.count ?? 0) + 1;
    this.pinFailures.set(key, { count, last: now });
    return result('wrong', pinDelayMs(count));
  }

  private static newCodes(): string[] {
    const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    const half = () =>
      Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(
        '',
      );
    return Array.from({ length: 10 }, () => `${half()}-${half()}`);
  }

  private static canonicalCode(code: string): string {
    const n = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return n.length === 8 ? `${n.slice(0, 4)}-${n.slice(4)}` : n;
  }

  async verifyPin(userId: string, pin: string, role?: string): Promise<PinCheck> {
    this.record('verifyPin', [userId]);
    const user = this.rights.readUser(userId);
    if (user.actief === false)
      throw backendError('invalid_argument', 'Deze gebruiker is gedeactiveerd.');
    if (typeof user.pinHash !== 'string' || !user.pinHash) {
      return { outcome: 'noPin', retryAfterMs: 0, user: null, recoveryCodes: null };
    }
    const check = this.checkPin(userId, pin);
    if (check.outcome === 'ok') this.login(userId, role);
    return check;
  }

  /**
   * The PIN check of the login, `changePin` and `renewRecoveryCodes`: no login, the role stays.
   * A right temporary PIN (M2.1) is `mustChange`, as the core's `check_pin`.
   */
  private checkPin(userId: string, pin: string): PinCheck {
    const user = this.rights.readUser(userId);
    const check = this.throttled(`pin:${userId}`, () => user.pinHash === `mock$${pin}`);
    return check.outcome === 'ok' && hasTemporaryPin(user)
      ? { ...check, outcome: 'mustChange' }
      : check;
  }

  async setFirstPin(userId: string, pin: string, role?: string): Promise<PinCheck> {
    this.record('setFirstPin', [userId]);
    checkPinFormat(pin);
    const user = this.rights.readUser(userId);
    if (user.actief === false)
      throw backendError('invalid_argument', 'Deze gebruiker is gedeactiveerd.');
    // Set on another PC meanwhile: the core's `conflict` (review 1.0 m52).
    if (user.pinHash) {
      throw backendError('conflict', `conflict on gebruikers/${userId}.json`, {
        path: `gebruikers/${userId}.json`,
      });
    }
    const r = role ?? (user.isAdmin === true ? 'beheer' : 'docent');
    if (!this.rights.roleAllowed(userId, r)) this.login(userId, r); // throws the core's message
    const codes = user.isAdmin === true ? MockApi.newCodes() : null;
    const saved = this.writeUser(userId, (u) => {
      u.pinHash = `mock$${pin}`;
      if (codes) u.recoveryCodeHashes = codes.map((c) => `mock$${c}`);
    });
    this.login(userId, r);
    return { outcome: 'ok', retryAfterMs: 0, user: saved, recoveryCodes: codes };
  }

  async changePin(currentPin: string, newPin: string): Promise<PinCheck> {
    this.record('changePin', []);
    checkPinFormat(newPin);
    const id = this.authSession;
    if (!id) throw backendError('forbidden', 'Niet ingelogd.');
    const check = this.checkPin(id, currentPin);
    if (check.outcome !== 'ok') return check;
    const saved = this.writeUser(id, (u) => {
      u.pinHash = `mock$${newPin}`;
    });
    return { ...check, user: saved };
  }

  async resetPin(userId: string, temporaryPin?: string): Promise<Json> {
    this.record('resetPin', [userId]);
    const admin = this.rights.requireAdmin();
    if (admin === userId)
      throw backendError('invalid_argument', 'Wijzig je eigen pincode via je profiel.');
    const targetIsAdmin = this.rights.readUser(userId).isAdmin === true;
    if (targetIsAdmin && temporaryPin === undefined)
      throw backendError(
        'invalid_argument',
        'Geef een tijdelijke pincode: een beheerder kiest daarna zelf een nieuwe.',
      );
    if (!targetIsAdmin && temporaryPin !== undefined)
      throw backendError(
        'invalid_argument',
        'Alleen een beheerder krijgt een tijdelijke pincode; een docent kiest zelf een nieuwe bij de volgende keer inloggen.',
      );
    if (temporaryPin !== undefined) checkPinFormat(temporaryPin);
    return this.writeUser(userId, (u) => {
      if (temporaryPin === undefined) {
        delete u.pinHash;
        delete u.pinTemporary;
      } else {
        u.pinHash = `mock$${temporaryPin}`;
        u.pinTemporary = u.pinHash;
      }
    });
  }

  async changeTemporaryPin(
    userId: string,
    temporaryPin: string,
    newPin: string,
    role?: string,
  ): Promise<PinCheck> {
    this.record('changeTemporaryPin', [userId]);
    checkPinFormat(newPin);
    const check = this.checkPin(userId, temporaryPin);
    if (check.outcome === 'ok')
      throw backendError(
        'invalid_argument',
        'Deze pincode is niet tijdelijk (meer): log er gewoon mee in.',
      );
    if (check.outcome !== 'mustChange') return check;
    if (newPin === temporaryPin)
      throw backendError('invalid_argument', 'Kies een nieuwe pincode, niet de tijdelijke.');
    const user = this.rights.readUser(userId);
    const r = role ?? (user.isAdmin === true ? 'beheer' : 'docent');
    if (!this.rights.roleAllowed(userId, r)) this.login(userId, r); // throws the core's message
    const codes = user.isAdmin === true ? MockApi.newCodes() : null;
    const saved = this.writeUser(userId, (u) => {
      u.pinHash = `mock$${newPin}`;
      delete u.pinTemporary;
      if (codes) u.recoveryCodeHashes = codes.map((c) => `mock$${c}`);
    });
    this.login(userId, r);
    return { outcome: 'ok', retryAfterMs: 0, user: saved, recoveryCodes: codes };
  }

  async createAdmin(admin: NewAdminInput, temporaryPin: string): Promise<Json> {
    this.record('createAdmin', []);
    const by = this.rights.requireAdmin();
    this.refuseIfReadOnly();
    checkPinFormat(temporaryPin);
    const t = (v: string) => v.trim();
    const fields = {
      voornaam: t(admin.voornaam),
      tussenvoegsel: t(admin.tussenvoegsel),
      achternaam: t(admin.achternaam),
      afkorting: t(admin.afkorting),
    };
    const kleur = t(admin.kleur);
    if (!fields.voornaam) throw backendError('invalid_argument', 'Vul een voornaam in.');
    if (!fields.afkorting) throw backendError('invalid_argument', 'Vul een afkorting in.');
    if (!/^#[0-9a-fA-F]{6}$/.test(kleur)) throw backendError('invalid_argument', 'Kies een kleur.');
    let ms = Date.now();
    while (this.files.has(`gebruikers/gebr-${ms}.json`)) ms += 1;
    const id = `gebr-${ms}`;
    const hash = `mock$${temporaryPin}`;
    const user = stampMeta(
      {
        id,
        ...fields,
        vakken: this.rights.sectieKeys(),
        kleur,
        foto: null,
        isAdmin: true,
        actief: true,
        pinHash: hash,
        pinTemporary: hash,
      },
      null,
      by,
    );
    this.putFile(`gebruikers/${id}.json`, encoder.encode(JSON.stringify(user, null, 2) + '\n'));
    return publicUser(user) as unknown as Json;
  }

  async recoverWithCode(userId: string, code: string, newPin: string): Promise<PinCheck> {
    this.record('recoverWithCode', [userId]);
    checkPinFormat(newPin);
    const user = this.rights.readUser(userId);
    if (user.isAdmin !== true)
      throw backendError('forbidden', 'Alleen de beheerder heeft herstelcodes.');
    const hashes = Array.isArray(user.recoveryCodeHashes) ? user.recoveryCodeHashes : [];
    const used = `mock$${MockApi.canonicalCode(code)}`;
    const check = this.throttled(`recover:${userId}`, () => hashes.includes(used));
    if (check.outcome !== 'ok') return check;
    const saved = this.writeUser(userId, (u) => {
      u.recoveryCodeHashes = hashes.filter((h) => h !== used);
      u.pinHash = `mock$${newPin}`;
    });
    this.login(userId, 'beheer');
    return { ...check, user: saved };
  }

  async renewRecoveryCodes(pin: string): Promise<PinCheck> {
    this.record('renewRecoveryCodes', []);
    const admin = this.rights.requireAdmin();
    const check = this.checkPin(admin, pin);
    if (check.outcome !== 'ok') return check;
    const codes = MockApi.newCodes();
    const saved = this.writeUser(admin, (u) => {
      u.recoveryCodeHashes = codes.map((c) => `mock$${c}`);
    });
    return { ...check, user: saved, recoveryCodes: codes };
  }

  async loginGast(vak: string): Promise<void> {
    this.record('loginGast', [vak]);
    const on =
      (this.rights.schoolJson().secties?.[vak] as { gast?: unknown } | undefined)?.gast === true;
    if (!on) throw backendError('invalid_argument', 'Dit vak heeft geen gastaccount (meer).');
    this.authSession = `gast-${vak}`;
    this.authRole = `gast:${vak}`;
  }

  async copyOpdrachtToSectie(
    fromIds: string[],
    vak: string,
    picked: string[],
    teacherId: string,
    pin: string,
  ): Promise<CopiedTo> {
    this.record('copyOpdrachtToSectie', [fromIds, vak, picked, teacherId]);
    // As the core: the list is checked before the PIN (lowest letter first).
    if (!fromIds.length) throw backendError('invalid_argument', 'Kies minstens één versie.');
    if (new Set(fromIds).size !== fromIds.length)
      throw backendError('invalid_argument', 'Dezelfde opdracht staat twee keer in de lijst.');
    const sources = fromIds.map((id) => {
      const text = this.readText(`opdrachten/${id}/opdracht.json`);
      if (text === null) throw backendError('not_found', 'Opdracht niet gevonden.');
      return { id, source: JSON.parse(text) as Versioned & Record<string, unknown> };
    });
    if (sources.length > 1) {
      const g = groupOf(sources[0]!.source);
      if (!g || sources.some((x) => groupOf(x.source) !== g || !letterOf(x.source)))
        throw backendError(
          'invalid_argument',
          'Kopieer meerdere opdrachten alleen als versies van één groep.',
        );
      sources.sort((a, b) => letterOf(a.source)!.localeCompare(letterOf(b.source)!));
    }
    for (const { source } of sources) this.refuseOtherSectie(vakCodes(source), 'opdrachten');
    const { check, vakken: codes } = this.gastTarget(
      vak,
      picked,
      teacherId,
      pin,
      'kopieert een opdracht',
    );
    if (check.outcome !== 'ok')
      return {
        outcome: check.outcome,
        retryAfterMs: check.retryAfterMs,
        opdrachten: [],
        droppedObservaties: 0,
        droppedOnderwerpen: [],
      };
    const kennis = await eindtermen.eindtermenKennis();
    const weg = new Set<string>();
    let dropped = 0;
    let group: string | null = null;
    const copies: Value[] = [];
    let n = Date.now();
    for (const { id: fromId, source } of sources) {
      while (this.readText(`opdrachten/opdracht_${n}/opdracht.json`) !== null) n += 1;
      const newId = `opdracht_${n}`;
      for (const [rel, bytes] of [...this.files]) {
        const prefix = `opdrachten/${fromId}/`;
        if (rel.startsWith(prefix) && !rel.endsWith('/opdracht.json'))
          this.putFile(`opdrachten/${newId}/${rel.slice(prefix.length)}`, bytes);
      }
      dropped += Array.isArray(source.observaties) ? source.observaties.length : 0;
      const rest: Record<string, unknown> = { ...source };
      delete rest._meta;
      delete rest.versieGroep;
      const links = eindtermen.koppelingenNaar(
        kennis,
        this.lockFiles(),
        strList(rest.onderwerpen),
        codes,
      );
      links.weg.forEach((naam) => weg.add(naam));
      if (links.mee.length) rest.onderwerpen = links.mee;
      else delete rest.onderwerpen;
      if (sources.length > 1) rest.versieGroep = group ??= newId;
      const copy = stampMeta(
        { ...rest, id: newId, vakken: codes, observaties: [] },
        null as never,
        teacherId,
      ) as unknown as Value;
      this.putFile(
        `opdrachten/${newId}/opdracht.json`,
        encoder.encode(JSON.stringify(copy, null, 2) + '\n'),
      );
      copies.push(copy);
    }
    // As the core's write guard: the first saved `versie` raises minAppVersion (review 52 m7).
    // The mock's writes cannot fail halfway, so it needs no rollback.
    if (copies.some((c) => letterOf(c as unknown as Versioned)))
      this.raiseMinAppVersion(VERSIES_MIN_APP_VERSION);
    if (copies.some((c) => 'onderwerpen' in (c as object)))
      this.raiseMinAppVersion(eindtermen.EINDTERMEN_MIN_APP_VERSION);
    return {
      outcome: 'ok',
      retryAfterMs: 0,
      opdrachten: copies,
      droppedObservaties: dropped,
      droppedOnderwerpen: [...weg],
    };
  }

  /** As the core's `check_own_sectie` (reviews 50 m1, 52 n4): before the PIN. */
  private refuseOtherSectie(vakken: string[], what: string): void {
    const own = this.authRole?.startsWith('gast:') ? this.authRole.slice('gast:'.length) : null;
    if (own && !vakkenFit(vakken, own, this.rights.vakSchool()))
      throw backendError(
        'invalid_argument',
        `Een gast kopieert of deelt alleen ${what} van de eigen sectie.`,
      );
  }

  /** As `copy_to_sectie::authorize`: the gast's checks, then the target teacher's PIN. */
  private gastTarget(
    vak: string,
    picked: string[],
    teacherId: string,
    pin: string,
    what: string,
  ): { check: PinCheck; vakken: string[] } {
    if (!this.guest)
      throw backendError('forbidden', `Alleen een gast ${what} naar een andere sectie.`);
    if (this.authRole === `gast:${vak}`)
      throw backendError('invalid_argument', 'Kies een andere sectie dan die van de gast.');
    const codes = sectieCopyVakken(vak, picked, this.rights.vakSchool());
    if (typeof codes === 'string') throw backendError('invalid_argument', codes);
    const teacher = this.rights.readUser(teacherId);
    if (
      teacher.actief === false ||
      teacher.isAdmin === true ||
      !(teacher.vakken as string[] | undefined)?.includes(vak)
    )
      throw backendError('invalid_argument', 'Kies een actieve docent van dat vak.');
    const check = this.throttled(`pin:${teacherId}`, () => teacher.pinHash === `mock$${pin}`);
    return { check, vakken: codes };
  }

  private putJson(relPath: string, value: unknown): void {
    this.putFile(relPath, encoder.encode(JSON.stringify(value, null, 2) + '\n'));
  }

  /** As `copy_to_sectie::copy_rubric_to_sectie` (step 50c). */
  async copyRubricToSectie(
    fromId: string,
    vak: string,
    picked: string[],
    teacherId: string,
    pin: string,
    share: boolean,
  ): Promise<RubricCopiedTo> {
    this.record('copyRubricToSectie', [fromId, vak, picked, teacherId, share]);
    // As the core: the source is read and checked before the PIN.
    const text = this.readText(`rubrics/${fromId}.json`);
    if (text === null) throw backendError('invalid_argument', 'Rubric niet gevonden.');
    const source = JSON.parse(text) as Record<string, unknown>;
    this.refuseOtherSectie(vakCodes(source), 'rubrics');
    const { check, vakken: codes } = this.gastTarget(
      vak,
      picked,
      teacherId,
      pin,
      'kopieert een rubric',
    );
    const none = { rubric: null, sharedObservaties: 0, droppedObservaties: 0 };
    if (check.outcome !== 'ok')
      return { outcome: check.outcome, retryAfterMs: check.retryAfterMs, ...none };
    const { copy, linked } = rubricCopy(source, vak, share);
    let shared = 0;
    let missing = 0;
    if (share) {
      for (const id of linked) {
        const obs = this.readText(`observaties/${id}.json`);
        if (obs === null) {
          // A link to a missing observatie is dropped and counted (review 50 m2).
          dropObsLink(copy, id);
          missing++;
          continue;
        }
        this.putJson(
          `observaties/${id}.json`,
          withVak(JSON.parse(obs) as Record<string, unknown>, codes, teacherId),
        );
        shared++;
      }
    }
    const saved = stampMeta(copy, null as never, teacherId);
    this.putJson(`rubrics/${String(copy.id)}.json`, saved);
    return {
      outcome: 'ok',
      retryAfterMs: 0,
      rubric: saved as unknown as Value,
      sharedObservaties: shared,
      droppedObservaties: share ? missing : linked.length,
    };
  }

  /** As `copy_to_sectie::share_observatie_with_sectie` (step 50c). */
  async shareObservatieWithSectie(
    obsId: string,
    vak: string,
    picked: string[],
    teacherId: string,
    pin: string,
  ): Promise<ObsSharedWith> {
    this.record('shareObservatieWithSectie', [obsId, vak, picked, teacherId]);
    const sourceText = this.readText(`observaties/${obsId}.json`);
    if (sourceText === null) throw backendError('invalid_argument', 'Observatie niet gevonden.');
    this.refuseOtherSectie(vakCodes(JSON.parse(sourceText)), 'observaties');
    const { check, vakken: codes } = this.gastTarget(
      vak,
      picked,
      teacherId,
      pin,
      'deelt een observatie',
    );
    if (check.outcome !== 'ok')
      return { outcome: check.outcome, retryAfterMs: check.retryAfterMs, observatie: null };
    const text = this.readText(`observaties/${obsId}.json`);
    if (text === null) throw backendError('invalid_argument', 'Observatie niet gevonden.');
    const obs = withVak(JSON.parse(text) as Record<string, unknown>, codes, teacherId);
    this.putJson(`observaties/${obsId}.json`, obs);
    return { outcome: 'ok', retryAfterMs: 0, observatie: obs as unknown as Value };
  }

  async logout(): Promise<void> {
    this.record('logout', []);
    this.authSession = null;
    this.authRole = null;
  }

  /** The user logged in through the PIN methods (tests). */
  get loggedIn(): string | null {
    return this.authSession;
  }

  async saveTextAs(defaultName: string, content: string): Promise<string | null> {
    this.record('saveTextAs', [defaultName, content]);
    return `C:\\Users\\docent\\Documents\\${defaultName}`;
  }

  async listSnapshots(): Promise<SnapshotEntry[]> {
    this.record('listSnapshots', []);
    this.rights.requireAdmin();
    const names = this.snapshots.map((s) => s.name);
    const settings = snapshotSettings(JSON.parse(this.readText('instellingen.json') ?? 'null'));
    const kinds = snapshotKinds(names, settings);
    return names.map((name) => ({ name, kind: kinds.get(name) ?? null }));
  }

  async snapshotForFile(relPath: string): Promise<string | null> {
    this.record('snapshotForFile', [relPath]);
    this.rights.requireAdmin();
    return this.snapshots.find((s) => relPath in s.files)?.name ?? null;
  }

  async restoreFromSnapshot(relPath: string, snapshot: string): Promise<void> {
    this.record('restoreFromSnapshot', [relPath, snapshot]);
    this.rights.requireAdmin();
    if (berichten.isBerichtenPath(relPath))
      throw backendError(
        'invalid_argument',
        'Berichten worden niet uit een snapshot teruggezet: een verwijderd bericht zou dan terugkomen.',
      );
    const copy = this.snapshots.find((s) => s.name === snapshot)?.files[relPath];
    if (copy === undefined) throw backendError('not_found', `not found: ${relPath}`);
    this.putFile(relPath, encoder.encode(JSON.stringify(copy, null, 2) + '\n'));
    this.dataCheck.issues = this.dataCheck.issues.filter(
      (i) => !(i.kind === 'stamp' && i.path === relPath),
    );
  }

  /** Tests: a printed copy of `size` bytes (`rapporten/<jaar>/<naam>.pdf`). */
  seedPrintedCopy(relPath: string, size: number): void {
    this.putFile(relPath, new Uint8Array(size));
  }

  /** Tests: whether the file exists. */
  hasFile(relPath: string): boolean {
    return this.files.has(relPath);
  }

  /** The printed copies as `maatwerk_core::rapporten` sees them: `rapporten/<jaar>/*.pdf`. */
  private printedCopies(): { year: string; path: string; size: number }[] {
    const out: { year: string; path: string; size: number }[] = [];
    for (const [path, bytes] of this.files) {
      const m = /^rapporten\/(\d{4}-\d{4})\/[^/]+\.pdf$/i.exec(path);
      if (m) out.push({ year: m[1]!, path, size: bytes.length });
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  async rapportenUsage(): Promise<RapportenYear[]> {
    this.record('rapportenUsage', []);
    this.rights.requireAdmin();
    const years = new Map<string, { schooljaar: string; files: number; bytes: number }>();
    for (const c of this.printedCopies()) {
      const y = years.get(c.year) ?? { schooljaar: c.year, files: 0, bytes: 0 };
      y.files += 1;
      y.bytes += c.size;
      years.set(c.year, y);
    }
    return [...years.values()]
      .sort((a, b) => a.schooljaar.localeCompare(b.schooljaar))
      .map((y) => ({ schooljaar: y.schooljaar, files: y.files, kb: Math.ceil(y.bytes / 1024) }));
  }

  // ── Berichten (step 48; `mock-berichten.ts` mirrors the core) ─────────────

  /** What the berichten code reads and writes. */
  private berichtenFiles(): berichten.BerichtenFiles {
    const json = (rel: string): unknown => {
      const t = this.readText(rel);
      if (t === null) return null;
      try {
        return JSON.parse(t) as unknown;
      } catch {
        return null;
      }
    };
    return {
      json,
      dir: (d) => this.jsonFilesIn(d),
      folders: (d) => this.list(d).filter((n) => this.dirs.has(`${d}/${n}`)),
      put: (rel, data) => {
        // As the core's write guard: a tag with a level of OBIT or Bloom.
        if (needs16(rel, data)) this.raiseMinAppVersion(BEOORDELING_MIN_APP_VERSION);
        this.putFile(rel, encoder.encode(JSON.stringify(data, null, 2) + '\n'));
      },
      session: () => {
        const role = this.rights.role();
        return this.authSession && role !== null ? { userId: this.authSession, role } : null;
      },
      refuseReadOnly: () => this.refuseIfReadOnly(),
      raiseMinAppVersion: (min) => this.raiseMinAppVersion(min),
      now: () => new Date(),
      seen: this.berichtenSeen,
    };
  }

  /** The core's `Seen`: per user, the message ids shown on this PC (review 48 m3). */
  private readonly berichtenSeen = new Map<string, Set<string>>();

  async berichtenThreads(): Promise<ThreadSummary[]> {
    this.record('berichtenThreads', []);
    return berichten.listThreads(this.berichtenFiles());
  }

  async berichtenThread(thread: string): Promise<ThreadView> {
    this.record('berichtenThread', [thread]);
    return berichten.readThread(this.berichtenFiles(), thread);
  }

  async berichtenPost(thread: string, input: MessageInput): Promise<Message> {
    this.record('berichtenPost', [thread, input]);
    return berichten.postMessage(this.berichtenFiles(), thread, input);
  }

  async berichtenEdit(thread: string, messageId: string, input: MessageInput): Promise<Message> {
    this.record('berichtenEdit', [thread, messageId, input]);
    return berichten.editMessage(this.berichtenFiles(), thread, messageId, input);
  }

  async berichtenDelete(thread: string, messageId: string): Promise<Message> {
    this.record('berichtenDelete', [thread, messageId]);
    return berichten.deleteMessage(this.berichtenFiles(), thread, messageId);
  }

  async berichtenMarkRead(thread: string): Promise<string | null> {
    this.record('berichtenMarkRead', [thread]);
    return berichten.markRead(this.berichtenFiles(), thread);
  }

  async rapportenCleanup(before: string): Promise<RapportenCleanup> {
    this.record('rapportenCleanup', [before]);
    this.rights.requireAdmin();
    this.refuseIfReadOnly();
    if (!/^\d{4}-\d{4}$/.test(before))
      throw backendError('invalid_argument', `Geen schooljaar: "${before}"`);
    const done = { files: 0, bytes: 0, failed: [] as string[] };
    for (const c of this.printedCopies()) {
      if (c.year >= before) continue;
      this.files.delete(c.path);
      done.files += 1;
      done.bytes += c.size;
    }
    return { files: done.files, kb: Math.ceil(done.bytes / 1024), failed: done.failed };
  }

  // ── Live editor ───────────────────────────────────────────────────────────

  async editorOpen(opdrachtId: string, title: string): Promise<EditorOpened> {
    this.record('editorOpen', [opdrachtId, title]);
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtRead(opdrachtId);
    const files = await this.projectFilesStatus(opdrachtId);
    // EditorSettings::read: whole seconds 2-300 in instellingen.json, else 30.
    const instellingen = JSON.parse(this.readText('instellingen.json') ?? 'null') as {
      editor?: { compileTimeoutSeconds?: unknown };
    } | null;
    const t = instellingen?.editor?.compileTimeoutSeconds;
    this.editor.timeoutSeconds =
      typeof t === 'number' && Number.isInteger(t) && t >= 2 && t <= 300 ? t : 30;
    const session = this.editor.open((path) => this.readText(`opdrachten/${opdrachtId}/${path}`));
    return { session, files, timeoutSeconds: this.editor.timeoutSeconds };
  }

  async editorUpdate(session: number, path: string, text: string): Promise<number> {
    this.record('editorUpdate', [session, path, text.length]);
    return this.editor.update(session, path, text);
  }

  async editorUnset(session: number, path: string): Promise<number> {
    this.record('editorUnset', [session, path]);
    return this.editor.unset(session, path);
  }

  async editorRefresh(session: number): Promise<number> {
    this.record('editorRefresh', [session]);
    return this.editor.refresh(session);
  }

  async editorResend(session: number): Promise<number> {
    this.record('editorResend', [session]);
    return this.editor.resend(session);
  }

  async editorClose(session: number): Promise<void> {
    this.record('editorClose', [session]);
    this.editor.close(session);
  }

  async editorComplete(
    session: number,
    _path: string,
    text: string,
    offset: number,
    explicit: boolean,
  ): Promise<EditorCompletions | null> {
    return this.editor.complete(session, text, offset, explicit);
  }

  async editorHover(
    session: number,
    _path: string,
    text: string,
    offset: number,
  ): Promise<EditorHover | null> {
    return this.editor.hover(session, text, offset);
  }

  async editorDefinition(
    session: number,
    _path: string,
    text: string,
    offset: number,
  ): Promise<EditorRange | null> {
    return this.editor.definition(session, text, offset);
  }

  async editorJumpFromClick(
    session: number,
    page: number,
    x: number,
    y: number,
  ): Promise<EditorClickJump | null> {
    this.record('editorJumpFromClick', [session, page, x, y]);
    return this.editor.jumpFromClick(session, page, x, y);
  }

  async editorJumpFromCursor(
    session: number,
    _path: string,
    offset: number,
  ): Promise<EditorCursorJump | null> {
    return this.editor.jumpFromCursor(session, offset);
  }

  onEditorUpdate(cb: (update: EditorUpdateEvent) => void): Unsubscribe {
    return this.editor.onUpdate(cb);
  }

  async projectFilesStatus(opdrachtId: string): Promise<ProjectFileInfo[]> {
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtRead(opdrachtId);
    const out: ProjectFileInfo[] = [];
    for (const [file, bundled] of Object.entries(BUNDLED)) {
      const bytes = this.files.get(`opdrachten/${opdrachtId}/${file}`);
      const base = { file, bundledVersion: bundled.version };
      if (!bytes) {
        out.push({ ...base, state: 'missing', version: null, hash: null });
        continue;
      }
      const text = decoder.decode(bytes);
      const line = text.split('\n').find((l) => l.startsWith(bundled.marker));
      const version = line ? parseInt(line.slice(bundled.marker.length), 10) : null;
      const state =
        text === bundled.text
          ? 'current'
          : version !== null && version < bundled.version
            ? 'outdated'
            : 'modified';
      out.push({ ...base, state, version, hash: await sha1(bytes) });
    }
    return out;
  }

  async restoreProjectFile(
    opdrachtId: string,
    file: string,
    expectedHash: string | null,
  ): Promise<string> {
    this.record('restoreProjectFile', [opdrachtId, file, expectedHash]);
    checkOpdrachtId(opdrachtId);
    this.rights.refuseOpdrachtFolder(opdrachtId);
    const bundled = BUNDLED[file];
    if (!bundled) throw backendError('invalid_argument', `not a bundled project file: ${file}`);
    const rel = `opdrachten/${opdrachtId}/${file}`;
    const current = this.files.get(rel);
    const ok =
      expectedHash === null ? !current : !!current && (await sha1(current)) === expectedHash;
    if (!ok) throw backendError('conflict', `conflict on ${rel}`);
    const bytes = encoder.encode(bundled.text);
    this.putFile(rel, bytes);
    return sha1(bytes);
  }

  async bundledProjectFile(file: string): Promise<string> {
    const bundled = BUNDLED[file];
    if (!bundled) throw backendError('invalid_argument', `not a bundled project file: ${file}`);
    return bundled.text;
  }

  // ── Events ────────────────────────────────────────────────────────────────

  onDataChanged(cb: (changes: DataChange[]) => void): Unsubscribe {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  private closeListeners = new Set<() => Promise<boolean>>();
  /** Set once the window "closed" (requestClose): e2e checks what was saved before. */
  closed = false;

  onCloseRequested(cb: () => Promise<boolean>): Unsubscribe {
    this.closeListeners.add(cb);
    return () => this.closeListeners.delete(cb);
  }

  /** Test hook: the teacher closes the window; resolves when it closes or stays open. */
  async requestClose(): Promise<void> {
    const oks = await Promise.all([...this.closeListeners].map((cb) => cb()));
    if (oks.every(Boolean)) this.closed = true;
  }

  onAssignmentProgress(cb: (progress: { done: number; total: number }) => void): Unsubscribe {
    this.progressListeners.add(cb);
    return () => this.progressListeners.delete(cb);
  }

  /**
   * The mock build copies the core's font next to the pages (ui/vite/emoji-font.ts). Resolved
   * against the page, so the demo under `/<repo>/demo/` on GitHub Pages finds it too.
   */
  emojiFontUrl(): string {
    return new URL('maatwerk-emoji.ttf', document.baseURI).href;
  }

  pdfUrl(pdfPath: string): string {
    let url = this.pdfUrls.get(pdfPath);
    if (!url) {
      const bytes = this.pdfs.get(pdfPath) ?? cannedPdf([['Geen PDF (mock)']]);
      url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
      this.pdfUrls.set(pdfPath, url);
    }
    return url;
  }
}
