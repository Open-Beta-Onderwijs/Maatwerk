// SPDX-License-Identifier: AGPL-3.0-or-later

// The bridge between the UI and the backend: the methods ported from the
// reference `window.rtti` (docs/archive/phase-1/reference/ipc-api.md; ADR-0002 section 2), the
// ones added in the port, and the event subscriptions. Every method resolves to
// its data and rejects with a `BackendError` (`errors.ts`: Rust's `{ code,
// message, details }`); "missing" is a value (null), not an error. The
// reference's result shapes (`{ ok, reason }`, `{ success, error }`, ...) are
// gone (step 44b).
//
// Dropped on purpose: listScoreFiles, typstVersion, compileTypst (no call
// site) and renderAssignmentPdf (only reachable through a dead editor proxy
// branch).
//
// Data format v2 (Step 7a, docs/archive/phase-2/reference/data-files-v2.md): the opdracht
// methods work on folders `opdrachten/<id>/` (C14), so createAssignmentTypFile,
// copyOpdrachtImages and deleteOpdrachtImages became createOpdrachtFolder,
// copyOpdrachtFolder and deleteOpdrachtFolder, and the Typst methods take an
// opdracht id instead of a `.typ` file name.

/** Any JSON value as stored in the data folder. */
export type Json = unknown;

export type { PrintName } from '../domain/print';
import type {
  CopiedTo,
  ObsSharedWith,
  RubricCopiedTo,
  DataFolderStatus,
  EditorClickJump,
  EditorCompletions,
  EditorCursorJump,
  EditorHover,
  EditorOpened,
  EditorRange,
  EditorUpdateEvent,
  ImageStored,
  MigrationStatus,
  Message,
  MessageInput,
  ProjectFileInfo,
  RenderedBatch,
  RenderedPdf,
  RenderedSvg,
  ThreadSummary,
  ThreadView,
} from './bindings';
export type { Message, MessageInput, Tag, TagKind, ThreadSummary, ThreadView } from './bindings';

/** Results of the opdracht image methods; `rejected` carries Dutch text for the teacher. */
export type { ImageStored, RenderedBatch, RenderedPdf, RenderedSvg } from './bindings';

export interface DataChange {
  /** Posix path relative to the data folder. */
  relPath: string;
  kind: 'added' | 'changed' | 'deleted';
  /** The file's `_meta` for non-array JSON, else null. */
  meta: Record<string, unknown> | null;
}

/**
 * The data folder as opened at start (generated from Rust). `error` is set
 * when it cannot be used (e.g. `unsupported_schema`, `io`); the app then shows
 * the startup error screen instead of running on empty data (review 4b m5).
 */
export type { ChosenFolder, DataFolderStatus, MigrationStatus, ProblemInfo } from './bindings';
import type { ChosenFolder, ProblemInfo } from './bindings';

/** Live editor types (generated from Rust, Step 8b). */
export type {
  EditorCompletions,
  EditorDiagnostic,
  EditorHover,
  EditorPoint,
  EditorRange,
  EditorUpdateEvent,
  EditorVragen,
} from './bindings';

export interface BatchJob {
  key: string;
  /** The opdracht folder `opdrachten/<id>/`. */
  opdrachtId: string;
  label?: string;
  /** Missing fields are empty (the answer key sends only the title). */
  header?: Partial<{
    title: string;
    student: string;
    group: string;
    exam: string;
    observaties: { icon: string; name: string }[];
  }>;
  /** `plain`: the opdracht without the student block (printed from the Opdrachten tab). */
  mode?: 'student' | 'plain' | 'answers';
}

export interface BatchOptions {
  includeAnswers?: boolean;
  duplex?: boolean;
  outputName?: string;
}

export interface OpdrachtImage {
  /** Relative to the opdracht folder, e.g. `images/<name>.png`. */
  file: string;
  name: string;
  /** PNG data URL, or null when the image cannot be decoded (SVG). */
  thumb: string | null;
}

export type Unsubscribe = () => void;

/** The data check (Gegevenscontrole) and other admin results. */
export type {
  DataCheck,
  DataIssue,
  RubricUse,
  RapportenYear,
  RapportenCleanup,
  SnapshotEntry,
} from './bindings';
import type {
  DataCheck,
  PinCheck,
  NewAdminInput,
  RubricUse,
  RapportenYear,
  RapportenCleanup,
  SnapshotEntry,
} from './bindings';
/** Result of the PIN methods (Step 7b). */
export type { NewAdminInput, PinCheck } from './bindings';

import type { PrintName } from '../domain/print';
import type { VakNumbers } from '../domain/numbers';
import type { ObsUsage } from '../domain/obs-locks';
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
} from '../domain/eindtermen';
import type {
  HernummerPlan,
  HernummerUitkomst,
  SchoolUsage,
  VakCatalogue,
} from '../domain/vak-catalogue';
import type { AiApi } from './ai-api';

export interface MaatwerkApi {
  /** The AI assistant (step 32, `ai-api.ts`). */
  readonly ai: AiApi;

  // ── JSON storage ──────────────────────────────────────────────────────────
  /** Parsed JSON, or null when missing; an unreadable file rejects with `corrupt_json`. */
  readJson(relPath: string): Promise<Json | null>;
  /**
   * `{ data, hash }`; `{ data: null, hash: null }` when missing. An unreadable file rejects with
   * `corrupt_json`, `details.found` its hash: writing with that `expectedHash` replaces exactly
   * that file (4a m4).
   */
  readJsonVersioned(relPath: string): Promise<{ data: Json; hash: string | null }>;
  /**
   * Resolves to the new content hash. With `cas`, the file must still have `expectedHash`
   * (null: must not exist), else `conflict`. Refusals: `read_only`, `locked`, `forbidden`,
   * `edit_locked`, `invalid_argument` (Dutch message), `tampered`.
   */
  writeJson(
    relPath: string,
    data: Json,
    opts?: { cas?: boolean; expectedHash?: string | null },
  ): Promise<string>;
  /** Year folders (`YYYY-YYYY`), newest first. */
  listYears(): Promise<string[]>;
  /** Creates the year's folder skeleton; returns its absolute path. */
  ensureYear(year: string): Promise<string>;
  /** Parsed contents of every `*.json` directly in the folder; unparsable files are skipped. */
  readAllJson(dirRelPath: string): Promise<Json[]>;
  /** readAllJson with each file's name: one call for a folder of records (Step 7c). */
  readJsonDir(dirRelPath: string): Promise<{ name: string; data: Json }[]>;
  /** Every `opdrachten/<id>/opdracht.json` (C14). */
  readOpdrachten(): Promise<Json[]>;
  /** Refused like writeJson; a missing file is no error. */
  deleteFile(relPath: string): Promise<void>;
  /** Absolute data folder; the editor only uses it as a "ready" flag. */
  getDataDir(): Promise<string>;

  // ── Text files (opdracht .typ) ────────────────────────────────────────────
  /** The text and its hash for a later checked write (C17); null when missing. */
  readTextFileVersioned(relPath: string): Promise<{ text: string; hash: string } | null>;
  /**
   * Writes `opdrachten/<id>/<name>.typ`; resolves to the new hash. With `expectedHash` the file
   * must still have that hash (`''`: must not exist), else `conflict` (C17).
   */
  writeTextFile(relPath: string, content: string, expectedHash?: string | null): Promise<string>;
  /** `main.typ`, `lib.typ` and `opdracht.typ` for a new opdracht; existing files stay. */
  createOpdrachtFolder(opdrachtId: string): Promise<void>;

  // ── Opdracht images ───────────────────────────────────────────────────────
  listOpdrachtImages(opdrachtId: string): Promise<OpdrachtImage[]>;
  saveOpdrachtImage(
    opdrachtId: string,
    name: string,
    ext: string,
    base64: string,
    overwrite?: boolean,
  ): Promise<ImageStored>;
  pickImageFile(): Promise<{ token: string; name: string; ext: string } | null>;
  importOpdrachtImage(
    opdrachtId: string,
    token: string,
    name: string,
    overwrite?: boolean,
  ): Promise<ImageStored>;
  /** Clipboard image as base64 PNG, or null. */
  readClipboardImage(): Promise<string | null>;
  /** Copies the Typst files and images of an opdracht folder (not `opdracht.json`). */
  copyOpdrachtFolder(fromId: string, toId: string): Promise<void>;
  /**
   * "Versie toevoegen" (step 52): a full copy of opdracht `id` as the next version of its group
   * (a lone opdracht first joins a new group). Resolves to the new version's `opdracht.json`.
   */
  addOpdrachtVersion(id: string): Promise<Json>;
  deleteOpdrachtFolder(opdrachtId: string): Promise<void>;

  // ── Presence, session, photos ─────────────────────────────────────────────
  updatePresence(userId: string | null, state?: Record<string, unknown>): Promise<void>;
  readLocalSession(): Promise<Record<string, unknown> | null>;
  writeLocalSession(data: Record<string, unknown>): Promise<void>;
  readPhotoAsDataUrl(relPath: string): Promise<string | null>;
  savePhoto(relPath: string, base64Data: string): Promise<void>;

  // ── Typst ─────────────────────────────────────────────────────────────────
  // `pdfPath` in the results is an output ID in the app (not a file path):
  // pass it to pdfUrl, openPath or printPdf. `warnings` are Typst's warning
  // texts (e.g. a character no font has); the dialogs show them (F-04). A
  // failed compile rejects with `typst`, its message Typst's error text.
  renderRapportPdf(
    examId: string,
    students: unknown[],
    examInfo: Record<string, unknown>,
  ): Promise<RenderedPdf>;
  /** The PO rapport (step 24): `students` and `poInfo` from `domain/po-rapport.ts`. */
  renderPoRapportPdf(
    examId: string,
    students: unknown[],
    poInfo: Record<string, unknown>,
  ): Promise<RenderedPdf>;
  /** The empty rubric (step 51): `rubricInfo` from `domain/rubric-print.ts`. */
  renderRubricPdf(rubricInfo: Record<string, unknown>): Promise<RenderedPdf>;
  /** The rubric preview panel (step 51b): the same rubric as one SVG per page. */
  renderRubricSvg(rubricInfo: Record<string, unknown>): Promise<RenderedSvg>;
  renderAssignmentSvg(
    opdrachtId: string,
    title: string,
    previewContent?: string,
  ): Promise<RenderedSvg>;
  /** No jobs: rejects with `invalid_argument` ("Er is niets om te genereren."). */
  renderAssignmentBatch(jobs: BatchJob[], opts?: BatchOptions): Promise<RenderedBatch>;

  // ── Shell ─────────────────────────────────────────────────────────────────
  /**
   * Opens a render output (`pdfPath`) or a printed copy (`rapporten/<schooljaar>/<name>.pdf`)
   * with the OS. Nothing else (review 6a M1).
   */
  openPath(target: string): Promise<void>;
  /**
   * Shows a folder of the data folder in the file manager (`''` = the data folder itself).
   * Folders only (step 28).
   */
  openDataFolder(relPath: string): Promise<void>;

  // ── Events ────────────────────────────────────────────────────────────────
  /** The migration to 1.3 at start (`MigrationStatus`). */
  onMigrationChanged(cb: (status: MigrationStatus) => void): Unsubscribe;
  onDataChanged(cb: (changes: DataChange[]) => void): Unsubscribe;
  onAssignmentProgress(cb: (progress: { done: number; total: number }) => void): Unsubscribe;
  /**
   * The window is about to close (the teacher quits the app): `cb` runs first and the window
   * closes when it is done (step 37, review 23 m4); resolving `false` keeps it open (review 37
   * M1). Keep it short: it holds the window open.
   */
  onCloseRequested(cb: () => Promise<boolean>): Unsubscribe;

  // ── New in the port (not a reference IPC method) ──────────────────────────
  /**
   * URL under which the PDF viewer iframe can load a PDF returned by a render
   * method. Replaces the reference's `'file:///' + pdfPath`, which a webview
   * cannot load.
   */
  pdfUrl(pdfPath: string): string;
  /**
   * URL of the embedded emoji font (Noto Color Emoji, the same copy the PDFs use), for
   * `utils/emoji-font.ts`. Served from the binary, not the data folder.
   */
  emojiFontUrl(): string;
  /**
   * "Afdrukken": copies a render output into `rapporten/` next to the data
   * folder under a descriptive name and opens the copy with the OS (ADR-0002
   * section 9, C15, C18). Resolves to the copy's path relative to that shared
   * folder; rejects when it cannot be written.
   */
  printPdf(pdfPath: string, name: PrintName): Promise<string>;
  /** The school year whose folder the watcher polls (ADR-0003 C7); null: config.json. */
  setWatchYear(year: string | null): Promise<void>;
  /** Checked before anything else at start (not a reference method). */
  dataFolderStatus(): Promise<DataFolderStatus>;
  /** The migration to 1.3 as it is now; unlike `dataFolderStatus` it does not wait for it. */
  migrationStatus(): Promise<MigrationStatus>;
  /** What the migration of this folder did (admin); null for a folder that started in 1.3. */
  migrationReport(): Promise<MigrationStatus['report']>;
  /** "Gegevenscontrole" and "Map openen" after a failed migration: `forbidden` otherwise. */
  migrationCheck(): Promise<DataCheck>;
  migrationOpenFolder(): Promise<void>;
  /** Closes the window, and with it the app. */
  closeApp(): Promise<void>;
  /** "Opnieuw proberen" on the startup error screen: restarts the app. */
  restartApp(): Promise<void>;
  /**
   * Error `key_file` at start (step 41b): where a copy of `sleutels.json` that fits the folder
   * was found ("de reservekopie in snapshots", ...); null when none fits.
   */
  keyFileCopy(): Promise<string | null>;
  /** "Sleutel herstellen": puts that copy back; the caller restarts. */
  restoreKeyFile(): Promise<string>;
  /**
   * First run / "Andere map kiezen…" (step 16a): the folder dialog; stores the data folder on
   * this PC and resolves to it, `null` if cancelled. An empty folder is not stored yet
   * (`empty: true`): the UI asks first, then calls `startNewDataFolder` (review 1.0 M1). Rejects
   * with `invalid_argument` (Dutch message) for a folder that is not a data folder and not empty.
   */
  chooseDataFolder(): Promise<ChosenFolder | null>;
  /**
   * "Nieuwe gegevens beginnen": stores the empty folder `chooseDataFolder` picked last as the
   * start of a new school; resolves to it. Rejects with `invalid_argument` when it is no longer
   * empty.
   */
  startNewDataFolder(): Promise<string>;
  /** "Over Maatwerk > Probleem melden": the log folder on this PC and the version. */
  problemInfo(): Promise<ProblemInfo>;
  /** Opens the log folder; rejects when there is none or it cannot be opened. */
  openLogFolder(): Promise<void>;
  /** Writes an error the UI did not handle to the log file (text and stack, no data). */
  logUiError(message: string): Promise<void>;
  /** `validate-data` on the open folder (admin, "Gegevenscontrole"). */
  validateDataFolder(): Promise<DataCheck>;
  /** Per rubric id, the PO's in any school year that use it (step 21, decision 20). */
  rubricUsage(): Promise<Partial<Record<string, RubricUse[]>>>;
  /** Whether any student has data for the exam (maatwerk-core::locks::has_data, step 41). */
  examHasData(year: string, vak: string, examId: string): Promise<boolean>;
  /**
   * Saves a herkansing family at once (decision 5): every member with its `_meta.rev`; the
   * core checks they agree and saves the attempts, then the original. Returns the saved exams.
   */
  saveExamFamily(year: string, exams: Json[]): Promise<Json[]>;
  /** The students with data in the school year, in any vak (step 41). */
  studentsWithData(year: string): Promise<string[]>;
  /**
   * Everything the list screens show for one school year and vak, computed in Rust (step 38):
   * cards, Verzamelkaarten, group statistics, shown r/SE under the school's Cijfergemiddelden.
   */
  vakNumbers(year: string, vak: string): Promise<VakNumbers>;
  /** Where every observatie is used, in every vak (decision 217): scopes only. */
  observatieUsage(): Promise<ObsUsage>;
  /** Bijlage VI and the vak pairs that never go together (M3 decisions 33, 61). */
  vakCatalogue(): Promise<VakCatalogue>;
  /** What uses each vak and sectie, over every year (M3 decision 70); the admin only. */
  schoolUsage(): Promise<SchoolUsage>;
  /** The examenprogramma's and suggestions of a vak and schoolsoort (M5.4); any login. */
  eindtermenCatalogus(vraag: EindtermenVraag): Promise<EindtermenCatalogus>;
  /** The list of a vak with its numbers and badges; its sectie and the admin (M5 decision 50). */
  eindtermenLijst(vraag: EindtermenVraag): Promise<LijstStand>;
  /** The leerlijn of a programme (null: a vak without one); its sectie and the admin. */
  leerlijnLijst(vraag: EindtermenVraag, programma: string | null): Promise<LeerlijnStand>;
  /** Where the items of the list are used; its sectie and the admin. */
  eindtermenGebruik(vraag: EindtermenVraag): Promise<EindtermenGebruik>;
  /** The names of the toetsen and opdrachten that use one onderwerp of the list; as above. */
  onderwerpPlekken(vraag: EindtermenVraag, onderwerp: string): Promise<OnderwerpPlekken>;
  /** Loads, copies, removes or splits; the bestuur of the sectie and the admin. */
  eindtermenWijzig(vraag: EindtermenVraag, actie: EindtermenActie): Promise<EindtermenGewijzigd>;
  /** Only the names of what these opdrachten link, whatever sectie the lists are of. */
  onderwerpNamen(opdrachten: string[]): Promise<OpdrachtOnderwerpen[]>;
  /**
   * The new toetsnummers of this school year when `school.json` becomes `school`; null: those that
   * put double numbers right (M3 decision 90). Writes nothing.
   */
  renumberPlan(school: Json | null): Promise<HernummerPlan>;
  /** Saves `school` and the numbers of the confirmed plan, or returns the new plan. */
  renumberApply(school: Json | null, controle: string): Promise<HernummerUitkomst>;
  /** JSON files read with a missing or wrong stamp since start (C19). */
  /** Afgeschermde files that did not open since start (ADR-0012 item 7): not shown, read-only. */
  tamperedFiles(): Promise<string[]>;
  /** "Accepteren": re-stamps the file as it is. */
  acceptStamp(relPath: string): Promise<void>;

  // ── Accounts and snapshots (Step 7b) ──────────────────────────────────────
  // PINs are checked in Rust; the backend remembers who logged in, so the
  // admin-only methods do not trust the UI. Rejections carry a Dutch message.
  /**
   * Login; `noPin`: the user sets a PIN first (`setFirstPin`). `role` (step 35): `docent`,
   * `bestuur:<vak>` or `beheer`, checked by the backend; absent: beheer for the admin, else docent.
   */
  verifyPin(userId: string, pin: string, role?: string): Promise<PinCheck>;
  /** First login or after a reset; the admin also gets `recoveryCodes` (show once). */
  setFirstPin(userId: string, pin: string, role?: string): Promise<PinCheck>;
  /** The logged-in user's own PIN. */
  changePin(currentPin: string, newPin: string): Promise<PinCheck>;
  /**
   * Admin only: the teacher sets a new PIN at the next login; another admin gets `temporaryPin`
   * (M2.1, required for an admin). Resolves to the user as written.
   */
  resetPin(userId: string, temporaryPin?: string): Promise<Json>;
  /**
   * M2.1: after `verifyPin` said `mustChange`, the temporary PIN and the user's own; on `ok` the
   * user is logged in and an admin gets `recoveryCodes` (show once).
   */
  changeTemporaryPin(
    userId: string,
    temporaryPin: string,
    newPin: string,
    role?: string,
  ): Promise<PinCheck>;
  /** Admin only (M2.1): a new admin with every vak and a temporary PIN. Resolves to the user. */
  createAdmin(admin: NewAdminInput, temporaryPin: string): Promise<Json>;
  /** "Pincode vergeten" (admin): a recovery code (used up) and a new PIN. */
  recoverWithCode(userId: string, code: string, newPin: string): Promise<PinCheck>;
  /** Admin, with the PIN: ten new recovery codes replace the old ones. */
  renewRecoveryCodes(pin: string): Promise<PinCheck>;
  logout(): Promise<void>;
  /**
   * Step 36: the gast of `vak` logs in without a PIN (the admin's switch); from then on the
   * backend refuses every write (`read_only`) until logout.
   */
  loginGast(vak: string): Promise<void>;
  /**
   * "Kopieer naar…" (step 36): a gast copies opdrachten to sectie `vak` as teacher `teacherId`,
   * who confirms with their PIN once. `opdrachten` are the copies when `outcome` is `ok`. Two or
   * more ids must be versions of one group; they become a new group (step 52). For wiskunde
   * `vakken` names the copy's vakken in a sectie with several (at least one, step 50.0b); else empty.
   */
  copyOpdrachtToSectie(
    fromIds: string[],
    vak: string,
    vakken: string[],
    teacherId: string,
    pin: string,
  ): Promise<CopiedTo>;
  /**
   * Step 50c: a gast copies a rubric to sectie `vak` as teacher `teacherId` (their PIN). `share`:
   * the linked observaties also get the vak (of several: `vakken`), else the copy drops them.
   */
  copyRubricToSectie(
    fromId: string,
    vak: string,
    vakken: string[],
    teacherId: string,
    pin: string,
    share: boolean,
  ): Promise<RubricCopiedTo>;
  /** Step 50c: "Ook gebruiken in mijn vak…", observatie `obsId` also of `vak` (`vakken`). */
  shareObservatieWithSectie(
    obsId: string,
    vak: string,
    vakken: string[],
    teacherId: string,
    pin: string,
  ): Promise<ObsSharedWith>;
  /** "Opslaan als" dialog for a text file; the path, or null when cancelled. */
  saveTextAs(defaultName: string, content: string): Promise<string | null>;
  /** `snapshots/*.zip`, newest first, with the kind that keeps each (review 26-28 m6). */
  listSnapshots(): Promise<SnapshotEntry[]>;
  /** The newest snapshot with an intact copy of the JSON file, or null. */
  snapshotForFile(relPath: string): Promise<string | null>;
  /** Admin only: "Herstellen uit snapshot". */
  restoreFromSnapshot(relPath: string, snapshot: string): Promise<void>;
  /** Admin only: the printed copies in `rapporten/` per school year, oldest first (X-06). */
  rapportenUsage(): Promise<RapportenYear[]>;
  /** Admin only: "Opruimen", deletes the copies of the school years before `before`. */
  rapportenCleanup(before: string): Promise<RapportenCleanup>;

  // ── Berichten (step 48, F-38) ─────────────────────────────────────────────
  // The backend decides who reads a thread (decision 100); the generic file
  // methods refuse `berichten/`. Thread ids: `toets_<year>_<exam id>` (one per
  // attempt: a resit has its own; review 48 M1) or `opdracht_<opdracht id>`.
  /** The threads the user may read that have a message, newest first (the message menu). */
  berichtenThreads(): Promise<ThreadSummary[]>;
  /** One thread; rejects `forbidden` when the user may not read it. */
  berichtenThread(thread: string): Promise<ThreadView>;
  /** Posts a message (one U+FFFC per tag in `text`); resolves to it. */
  berichtenPost(thread: string, input: MessageInput): Promise<Message>;
  /** Bewerken, only the author: "(bewerkt)". */
  berichtenEdit(thread: string, messageId: string, input: MessageInput): Promise<Message>;
  /** Verwijderen, only the author: "Bericht verwijderd". */
  berichtenDelete(thread: string, messageId: string): Promise<Message>;
  /** Marks the thread read; resolves to the stored time (null for a Gast). */
  berichtenMarkRead(thread: string): Promise<string | null>;

  // ── Live editor (Step 8b, ADR-0002 section 12) ────────────────────────────
  // One session per open opdracht; compile results arrive through
  // onEditorUpdate (only changed pages). Offsets are UTF-16, as CodeMirror
  // counts them; preview points are pt from a page's top left. Errors reject.
  /** Opens a session (closing any other); its first compile starts at once. */
  editorOpen(opdrachtId: string, title: string): Promise<EditorOpened>;
  /** New text for `path` (e.g. `opdracht.typ`); resolves to its generation. */
  editorUpdate(session: number, path: string, text: string): Promise<number>;
  /** Drops the buffer of `path`: the file on disk counts again. */
  editorUnset(session: number, path: string): Promise<number>;
  /** Compiles again, reading every disk file again (after an image was saved). */
  editorRefresh(session: number): Promise<number>;
  /** Compiles again and sends every page. */
  editorResend(session: number): Promise<number>;
  editorClose(session: number): Promise<void>;
  editorComplete(
    session: number,
    path: string,
    text: string,
    offset: number,
    explicit: boolean,
  ): Promise<EditorCompletions | null>;
  editorHover(
    session: number,
    path: string,
    text: string,
    offset: number,
  ): Promise<EditorHover | null>;
  editorDefinition(
    session: number,
    path: string,
    text: string,
    offset: number,
  ): Promise<EditorRange | null>;
  editorJumpFromClick(
    session: number,
    page: number,
    x: number,
    y: number,
  ): Promise<EditorClickJump | null>;
  editorJumpFromCursor(
    session: number,
    path: string,
    offset: number,
  ): Promise<EditorCursorJump | null>;
  onEditorUpdate(cb: (update: EditorUpdateEvent) => void): Unsubscribe;
  /** `main.typ` and `lib.typ` of the opdracht; unchanged old copies are updated silently. */
  projectFilesStatus(opdrachtId: string): Promise<ProjectFileInfo[]>;
  /** "Herstel standaardversie"; `expectedHash` null: the file must be missing. New hash. */
  restoreProjectFile(
    opdrachtId: string,
    file: string,
    expectedHash: string | null,
  ): Promise<string>;
  /** The bundled text of `main.typ` or `lib.typ` ("Bekijk verschillen"). */
  bundledProjectFile(file: string): Promise<string>;
}

declare global {
  interface Window {
    maatwerk: MaatwerkApi;
  }
}
