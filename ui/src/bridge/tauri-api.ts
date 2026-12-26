// SPDX-License-Identifier: AGPL-3.0-or-later

// The real backend: the generated tauri-specta commands (bindings.ts, ADR-0005).
// A command's `{ status: 'error' }` becomes a rejected `BackendError` with Rust's
// `{ code, message, details }` (errors.ts).

import { Channel, convertFileSrc } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type * as Ai from './ai-api';
import type { VakNumbers } from '../domain/numbers';
import type {
  EindtermenCatalogus,
  EindtermenGebruik,
  OnderwerpPlekken,
  EindtermenGewijzigd,
  LeerlijnStand,
  LijstStand,
  OpdrachtOnderwerpen,
} from '../domain/eindtermen';
import type { ObsUsage } from '../domain/obs-locks';
import type {
  HernummerPlan,
  HernummerUitkomst,
  SchoolUsage,
  VakCatalogue,
} from '../domain/vak-catalogue';
import { normaliseForTypst } from '../domain/rapport';
import type { DataChange, Json, MaatwerkApi, Unsubscribe } from './api';
import {
  commands,
  events,
  type CommandError,
  type EditorUpdateEvent,
  type MigrationStatus,
  type Value,
} from './bindings';
import { BackendError, backendError } from './errors';

export { BackendError } from './errors';

type Commands = typeof commands;
type Result<T> = { status: 'ok'; data: T } | { status: 'error'; error: CommandError };
type Progress = { done: number; total: number };

/** The URI scheme that serves render outputs (src-tauri/src/scheme.rs). */
const OUTPUT_SCHEME = 'maatwerk-out';
/** The emoji font on the output scheme (`EMOJI_FONT_PATH` in src-tauri/src/scheme.rs). */
const EMOJI_FONT_PATH = 'maatwerk-emoji.ttf';

/** What the API needs from Tauri; tests pass a fake. */
export interface Backend {
  commands: Commands;
  listenDataChanged(cb: (changes: DataChange[]) => void): Promise<() => void>;
  listenAssignmentProgress(cb: (progress: Progress) => void): Promise<() => void>;
  listenEditorUpdate(cb: (update: EditorUpdateEvent) => void): Promise<() => void>;
  listenMigration(cb: (status: MigrationStatus) => void): Promise<() => void>;
  closeWindow(): Promise<void>;
  /** The window's close request; it closes once `cb` is done, unless it resolves false. */
  listenCloseRequested?(cb: () => Promise<boolean>): Promise<() => void>;
  /** URL of a render output for the viewer iframe. */
  outputUrl(outputId: string): string;
}

const tauriBackend: Backend = {
  commands,
  // `meta` is whatever the file's `_meta` holds; the UI only reads objects from it.
  listenDataChanged: (cb) => events.dataChanged.listen((e) => cb(e.payload as DataChange[])),
  listenAssignmentProgress: (cb) => events.assignmentProgress.listen((e) => cb(e.payload)),
  listenEditorUpdate: (cb) => events.editorUpdate.listen((e) => cb(e.payload)),
  listenMigration: (cb) => events.migrationChanged.listen((e) => cb(e.payload)),
  // As `onCloseRequested` ends (core:window:allow-destroy).
  closeWindow: () => getCurrentWindow().destroy(),
  // Tauri awaits the handler, then destroys the window (core:window:allow-destroy) unless the
  // handler called preventDefault (the teacher chose to stay, review 37 M1). `cb` never throws
  // (`createTauriApi` catches: review 37 n7).
  listenCloseRequested: (cb) =>
    getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await cb())) event.preventDefault();
    }),
  // `http://maatwerk-out.localhost/<id>` on Windows, `maatwerk-out://localhost/<id>` elsewhere.
  outputUrl: (outputId) => convertFileSrc(outputId, OUTPUT_SCHEME),
};

/** The data, or the error as a BackendError. */
async function orThrow<T>(call: Promise<Result<T>>): Promise<T> {
  const r = await call;
  if (r.status === 'error') throw new BackendError(r.error);
  return r.data;
}

/** The command's JSON in the shape `ai-api.ts` declares for it. */
async function asJson<T>(call: Promise<Result<Value>>): Promise<T> {
  return (await orThrow(call)) as unknown as T;
}

/** `window.maatwerk.ai` over the `ai_*` commands (src-tauri/src/ai.rs). */
function createAiApi(c: Commands): Ai.AiApi {
  const json = (v: unknown) => v as Value;
  return {
    detect: (gebruiker, refresh) => asJson(c.aiDetect(gebruiker, refresh)),
    schoolAllows: () => orThrow(c.aiSchoolAllows()),
    saveSettings: (gebruiker, settings) => asJson(c.aiSaveSettings(gebruiker, json(settings))),
    send(gebruiker, opdrachtId, provider, request, onEvent) {
      const channel = new Channel<Value>();
      channel.onmessage = (event) => onEvent(event as unknown as Ai.AiEvent);
      return asJson(c.aiSend(gebruiker, opdrachtId, provider, json(request), channel));
    },
    stop: (opdrachtId) => c.aiStop(opdrachtId),
    conversations: (gebruiker, opdrachtId) => asJson(c.aiConversations(gebruiker, opdrachtId)),
    conversation: (gebruiker, opdrachtId, provider) =>
      asJson(c.aiConversation(gebruiker, opdrachtId, provider)),
    async newConversation(gebruiker, opdrachtId, provider) {
      await orThrow(c.aiNewConversation(gebruiker, opdrachtId, provider));
    },
    proposal: (gebruiker, opdrachtId, provider, current) =>
      asJson(c.aiProposal(gebruiker, opdrachtId, provider, current)),
    apply: (gebruiker, opdrachtId, provider, current, hunks, images) =>
      asJson(c.aiApply(gebruiker, opdrachtId, provider, current, hunks, images)),
    commitImages: (gebruiker, opdrachtId, provider, images) =>
      asJson(c.aiCommitImages(gebruiker, opdrachtId, provider, images)),
    async undoImages(gebruiker, opdrachtId, provider, images, keepHistory = false) {
      await orThrow(c.aiUndoImages(gebruiker, opdrachtId, provider, images, keepHistory));
    },
    proposalImage: (gebruiker, opdrachtId, provider, path) =>
      orThrow(c.aiProposalImage(gebruiker, opdrachtId, provider, path)),
    context: (gebruiker, opdrachtId) => orThrow(c.aiContext(gebruiker, opdrachtId)),
    async saveContext(gebruiker, opdrachtId, context) {
      await orThrow(c.aiSaveContext(gebruiker, opdrachtId, json(context)));
    },
    syllabusList: () => asJson(c.aiSyllabusList()),
    async openSyllabusFolder() {
      await orThrow(c.aiOpenSyllabusFolder());
    },
    pickAttachments: () => asJson(c.aiPickAttachments()),
  };
}

/** Compile warnings (e.g. characters without a font); the reference dropped them (T14). */
function logWarnings(warnings: string[]): void {
  for (const w of warnings) console.warn('[typst]', w);
}

/** Subscribes through a promise-returning listen; the returned function also works before it resolves. */
function subscribe<C>(listen: (cb: C) => Promise<() => void>, cb: C, what: string): Unsubscribe {
  let stopped = false;
  let unlisten: (() => void) | null = null;
  listen(cb)
    .then((fn) => {
      if (stopped) fn();
      else unlisten = fn;
    })
    .catch((e) => console.error(`[${what}] cannot listen:`, e));
  return () => {
    stopped = true;
    unlisten?.();
  };
}

/** A rendered result after its warnings went to the console. */
async function rendered<T extends { warnings: string[] }>(call: Promise<Result<T>>): Promise<T> {
  const data = await orThrow(call);
  logWarnings(data.warnings);
  return data;
}

async function done(call: Promise<Result<null>>): Promise<void> {
  await orThrow(call);
}

export function createTauriApi(backend: Backend = tauriBackend): MaatwerkApi {
  const c = backend.commands;
  // Presence calls run in call order: Tauri runs commands concurrently, and a
  // logout overtaken by a heartbeat would leave the teacher online (review 4b m3).
  let presenceQueue: Promise<unknown> = Promise.resolve();
  return {
    ai: createAiApi(c),

    // ── JSON storage ────────────────────────────────────────────────────────
    readJson: (relPath) => orThrow(c.readJson(relPath)),
    readJsonVersioned: async (relPath) =>
      (await orThrow(c.readJsonVersioned(relPath))) ?? { data: null, hash: null },
    writeJson: (relPath, data, opts) =>
      orThrow(c.writeJson(relPath, data as Value, Boolean(opts?.cas), opts?.expectedHash ?? null)),
    listYears: () => orThrow(c.listYears()),
    ensureYear: (year) => orThrow(c.ensureYear(year)),
    readAllJson: (dir) => orThrow(c.readAllJson(dir)) as Promise<Json[]>,
    readJsonDir: (dir) => orThrow(c.readJsonDir(dir)) as Promise<{ name: string; data: Json }[]>,
    readOpdrachten: () => orThrow(c.readOpdrachten()) as Promise<Json[]>,
    deleteFile: (relPath) => done(c.deleteFile(relPath)),
    getDataDir: () => orThrow(c.getDataDir()),

    // ── Text files ──────────────────────────────────────────────────────────
    readTextFileVersioned: (relPath) => orThrow(c.readTextFileVersioned(relPath)),
    writeTextFile: (relPath, content, expectedHash) =>
      orThrow(c.writeTextFile(relPath, content, expectedHash ?? null)),
    createOpdrachtFolder: (opdrachtId) => done(c.createOpdrachtFolder(opdrachtId)),

    // ── Opdracht images ─────────────────────────────────────────────────────
    // An invalid opdracht id rejects ('Ongeldige opdracht.'), as in the reference.
    listOpdrachtImages: (opdrachtId) => orThrow(c.listOpdrachtImages(opdrachtId)),
    saveOpdrachtImage: (opdrachtId, name, ext, base64, overwrite) =>
      orThrow(c.saveOpdrachtImage(opdrachtId, name, ext, base64, Boolean(overwrite))),
    pickImageFile: () => orThrow(c.pickImageFile()),
    importOpdrachtImage: (opdrachtId, token, name, overwrite) =>
      orThrow(c.importOpdrachtImage(opdrachtId, token, name, Boolean(overwrite))),
    readClipboardImage: () => orThrow(c.readClipboardImage()),
    copyOpdrachtFolder: (fromId, toId) => done(c.copyOpdrachtFolder(fromId, toId)),
    addOpdrachtVersion: (id) => orThrow(c.addOpdrachtVersion(id)) as Promise<Json>,
    deleteOpdrachtFolder: (opdrachtId) => done(c.deleteOpdrachtFolder(opdrachtId)),

    // ── Presence, session, photos ───────────────────────────────────────────
    // The reference only logs presence failures; a heartbeat must not throw.
    updatePresence(userId, state) {
      const run = presenceQueue.then(async () => {
        const r = await c.updatePresence(userId ?? null, (state ?? null) as Value);
        if (r.status === 'error') console.warn('[presence]', new BackendError(r.error).message);
      });
      presenceQueue = run.catch(() => {});
      return run;
    },
    readLocalSession: () =>
      orThrow(c.readLocalSession()) as Promise<Record<string, unknown> | null>,
    writeLocalSession: (data) => done(c.writeLocalSession(data as Value)),
    readPhotoAsDataUrl: (relPath) => orThrow(c.readPhotoAsDataUrl(relPath)),
    savePhoto: (relPath, base64Data) => done(c.savePhoto(relPath, base64Data)),

    // ── Typst ───────────────────────────────────────────────────────────────
    // A failed compile rejects with `typst`, its message Typst's error text.
    // Restores what the reference's toTypst did to the payload (review 5a M1).
    renderRapportPdf: (examId, students, examInfo) =>
      rendered(
        c.renderRapportPdf(
          examId,
          normaliseForTypst(students) as Value,
          normaliseForTypst(examInfo) as Value,
        ),
      ),
    renderPoRapportPdf: (examId, students, poInfo) =>
      rendered(
        c.renderPoRapportPdf(
          examId,
          normaliseForTypst(students) as Value,
          normaliseForTypst(poInfo) as Value,
        ),
      ),
    renderRubricPdf: (rubricInfo) =>
      rendered(c.renderRubricPdf(normaliseForTypst(rubricInfo) as Value)),
    renderRubricSvg: (rubricInfo) =>
      rendered(c.renderRubricSvg(normaliseForTypst(rubricInfo) as Value)),
    renderAssignmentSvg: (opdrachtId, title, previewContent) =>
      rendered(c.renderAssignmentSvg(opdrachtId, title, previewContent ?? null)),
    async renderAssignmentBatch(jobs, opts) {
      if (!Array.isArray(jobs) || jobs.length === 0)
        throw backendError('invalid_argument', 'Er is niets om te genereren.');
      return rendered(
        c.renderAssignmentBatch(
          jobs.map((j) => ({
            key: String(j.key),
            opdrachtId: j.opdrachtId,
            label: j.label ?? null,
            header: (j.header ?? null) as Value,
            mode: j.mode ?? null,
          })),
          {
            includeAnswers: opts?.includeAnswers ?? null,
            duplex: opts?.duplex ?? null,
            outputName: opts?.outputName ?? null,
          },
        ),
      );
    },

    // ── Shell ───────────────────────────────────────────────────────────────
    openPath: (target) => done(c.openPath(target)),
    openDataFolder: (relPath) => done(c.openDataFolder(relPath)),
    printPdf: (pdfPath, name) => orThrow(c.printPdf(pdfPath, name)),
    async setWatchYear(year) {
      const r = await c.setWatchYear(year);
      if (r.status === 'error') console.warn('[sync]', new BackendError(r.error).message);
    },
    dataFolderStatus: () => orThrow(c.dataFolderStatus()),
    migrationStatus: () => c.migrationStatus(),
    migrationReport: () => orThrow(c.migrationReport()),
    migrationCheck: () => orThrow(c.migrationCheck()),
    migrationOpenFolder: () => orThrow(c.migrationOpenFolder()).then(() => undefined),
    closeApp: () => backend.closeWindow(),
    restartApp: () => c.restartApp(),
    keyFileCopy: () => orThrow(c.keyFileCopy()),
    restoreKeyFile: () => orThrow(c.restoreKeyFile()),
    chooseDataFolder: () => orThrow(c.chooseDataFolder()),
    startNewDataFolder: () => orThrow(c.startNewDataFolder()),
    problemInfo: () => c.problemInfo(),
    openLogFolder: () => orThrow(c.openLogFolder()).then(() => undefined),
    logUiError: (message) => c.logUiError(message),
    validateDataFolder: () => orThrow(c.validateDataFolder()),
    rubricUsage: () => orThrow(c.rubricUsage()),
    examHasData: (year, vak, examId) => orThrow(c.examHasData(year, vak, examId)),
    saveExamFamily: (year, exams) =>
      orThrow(c.saveExamFamily(year, exams as Value[])) as Promise<Json[]>,
    studentsWithData: (year) => orThrow(c.studentsWithData(year)),
    // The command returns JSON; its shape is `VakNumbers` (maatwerk_core::numbers).
    vakNumbers: async (year, vak) =>
      (await orThrow(c.vakNumbers(year, vak))) as unknown as VakNumbers,
    vakCatalogue: async () => (await orThrow(c.vakCatalogue())) as unknown as VakCatalogue,
    schoolUsage: async () => (await orThrow(c.schoolUsage())) as unknown as SchoolUsage,
    eindtermenCatalogus: async (v) =>
      (await orThrow(
        c.eindtermenCatalogus(v.vak, v.schoolsoort, v.schooljaar),
      )) as unknown as EindtermenCatalogus,
    eindtermenLijst: async (v) =>
      (await orThrow(
        c.eindtermenLijst(v.vak, v.schoolsoort, v.schooljaar),
      )) as unknown as LijstStand,
    leerlijnLijst: async (v, programma) =>
      (await orThrow(
        c.leerlijnLijst(v.vak, v.schoolsoort, v.schooljaar, programma),
      )) as unknown as LeerlijnStand,
    eindtermenGebruik: async (v) =>
      (await orThrow(
        c.eindtermenGebruik(v.vak, v.schoolsoort, v.schooljaar),
      )) as unknown as EindtermenGebruik,
    onderwerpPlekken: async (v, onderwerp) =>
      (await orThrow(
        c.onderwerpPlekken(v.vak, v.schoolsoort, v.schooljaar, onderwerp),
      )) as unknown as OnderwerpPlekken,
    eindtermenWijzig: async (v, actie) =>
      (await orThrow(
        c.eindtermenWijzig(v.vak, v.schoolsoort, v.schooljaar, actie),
      )) as unknown as EindtermenGewijzigd,
    onderwerpNamen: async (opdrachten) =>
      (await orThrow(c.onderwerpNamen(opdrachten))) as unknown as OpdrachtOnderwerpen[],
    renumberPlan: async (school) =>
      (await orThrow(c.renumberPlan(school as Value))) as unknown as HernummerPlan,
    renumberApply: async (school, controle) =>
      (await orThrow(c.renumberApply(school as Value, controle))) as unknown as HernummerUitkomst,
    // JSON of `maatwerk_core::locks::usage::ObsUsage`.
    observatieUsage: async () => (await orThrow(c.observatieUsage())) as unknown as ObsUsage,
    tamperedFiles: () => orThrow(c.tamperedFiles()),
    acceptStamp: (relPath) => done(c.acceptStamp(relPath)),
    verifyPin: (userId, pin, role) => orThrow(c.verifyPin(userId, pin, role ?? null)),
    setFirstPin: (userId, pin, role) => orThrow(c.setFirstPin(userId, pin, role ?? null)),
    changePin: (currentPin, newPin) => orThrow(c.changePin(currentPin, newPin)),
    resetPin: (userId, temporaryPin) => orThrow(c.resetPin(userId, temporaryPin ?? null)),
    changeTemporaryPin: (userId, temporaryPin, newPin, role) =>
      orThrow(c.changeTemporaryPin(userId, temporaryPin, newPin, role ?? null)),
    createAdmin: (admin, temporaryPin) => orThrow(c.createAdmin(admin, temporaryPin)),
    recoverWithCode: (userId, code, newPin) => orThrow(c.recoverWithCode(userId, code, newPin)),
    renewRecoveryCodes: (pin) => orThrow(c.renewRecoveryCodes(pin)),
    async logout() {
      await orThrow(c.logout());
    },
    async loginGast(vak) {
      await orThrow(c.loginGast(vak));
    },
    copyOpdrachtToSectie: (fromIds, vak, vakken, teacherId, pin) =>
      orThrow(c.copyOpdrachtToSectie(fromIds, vak, vakken, teacherId, pin)),
    copyRubricToSectie: (fromId, vak, vakken, teacherId, pin, share) =>
      orThrow(c.copyRubricToSectie(fromId, vak, vakken, teacherId, pin, share)),
    shareObservatieWithSectie: (obsId, vak, vakken, teacherId, pin) =>
      orThrow(c.shareObservatieWithSectie(obsId, vak, vakken, teacherId, pin)),
    saveTextAs: (defaultName, content) => orThrow(c.saveTextAs(defaultName, content)),
    listSnapshots: () => orThrow(c.listSnapshots()),
    rapportenUsage: () => orThrow(c.rapportenUsage()),
    rapportenCleanup: (before) => orThrow(c.rapportenCleanup(before)),
    snapshotForFile: (relPath) => orThrow(c.snapshotForFile(relPath)),
    restoreFromSnapshot: (relPath, snapshot) => done(c.restoreFromSnapshot(relPath, snapshot)),

    // ── Berichten ───────────────────────────────────────────────────────────
    berichtenThreads: () => orThrow(c.berichtenThreads()),
    berichtenThread: (thread) => orThrow(c.berichtenThread(thread)),
    berichtenPost: (thread, input) => orThrow(c.berichtenPost(thread, input)),
    berichtenEdit: (thread, messageId, input) => orThrow(c.berichtenEdit(thread, messageId, input)),
    berichtenDelete: (thread, messageId) => orThrow(c.berichtenDelete(thread, messageId)),
    berichtenMarkRead: (thread) => orThrow(c.berichtenMarkRead(thread)),

    // ── Live editor ─────────────────────────────────────────────────────────
    editorOpen: (opdrachtId, title) => orThrow(c.editorOpen(opdrachtId, title)),
    editorUpdate: (session, path, text) => orThrow(c.editorUpdate(session, path, text)),
    editorUnset: (session, path) => orThrow(c.editorUnset(session, path)),
    editorRefresh: (session) => orThrow(c.editorRefresh(session)),
    editorResend: (session) => orThrow(c.editorResend(session)),
    editorClose: (session) => c.editorClose(session),
    editorComplete: (session, path, text, offset, explicit) =>
      orThrow(c.editorComplete(session, path, text, offset, explicit)),
    editorHover: (session, path, text, offset) =>
      orThrow(c.editorHover(session, path, text, offset)),
    editorDefinition: (session, path, text, offset) =>
      orThrow(c.editorDefinition(session, path, text, offset)),
    editorJumpFromClick: (session, page, x, y) =>
      orThrow(c.editorJumpFromClick(session, page, x, y)),
    editorJumpFromCursor: (session, path, offset) =>
      orThrow(c.editorJumpFromCursor(session, path, offset)),
    onEditorUpdate: (cb) => subscribe((f) => backend.listenEditorUpdate(f), cb, 'editor'),
    projectFilesStatus: (opdrachtId) => orThrow(c.projectFilesStatus(opdrachtId)),
    restoreProjectFile: (opdrachtId, file, expectedHash) =>
      orThrow(c.restoreProjectFile(opdrachtId, file, expectedHash)),
    bundledProjectFile: (file) => orThrow(c.bundledProjectFile(file)),

    // ── Events ──────────────────────────────────────────────────────────────
    onMigrationChanged: (cb) => subscribe((f) => backend.listenMigration(f), cb, 'migration'),
    onDataChanged: (cb) => subscribe((f) => backend.listenDataChanged(f), cb, 'sync'),
    onCloseRequested: (cb) => {
      const listen = backend.listenCloseRequested;
      if (!listen) return () => {};
      // A handler that throws would leave the window open for good: an error closes.
      const safe = async () => {
        try {
          return await cb();
        } catch (e) {
          console.error('[close]', e);
          return true;
        }
      };
      return subscribe((f) => listen(f), safe, 'close');
    },
    onAssignmentProgress: (cb) =>
      subscribe((f) => backend.listenAssignmentProgress(f), cb, 'assignment progress'),
    pdfUrl: (pdfPath) => backend.outputUrl(pdfPath),
    emojiFontUrl: () => backend.outputUrl(EMOJI_FONT_PATH),
  };
}
