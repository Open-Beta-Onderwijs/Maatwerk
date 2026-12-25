// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock backend's rights (split out of `mock-api.ts`, review 1.0 M12): the read rules, the
// write guards and the session checks of `maatwerk_core::rights` and the shell, on the mock's
// virtual data folder. `MockApi` owns the files and the login; this class reads them through
// `RightsHost`. Two rules for a call without a login:
// - the plain reads and writes pass, so a test can seed its data (the core refuses them);
// - the session-checked commands (`require…`, `docs/reference/rights.md` "Commands") and the
//   `data:changed` events follow the core: `mock-session-commands.test.ts` runs the core's table.

import { ADMIN_USER_FIELDS, PIN_USER_FIELDS } from '../../domain/gebruikers';
import { adminFlagRefusal } from './mock-admins';
import type { DataChange, Json } from '../api';
import { backendError } from '../errors';
import * as berichten from './mock-berichten';
import { sectieOf, vakkenFit, type VakSchool } from '../../domain/vakken';
import {
  bestuurOf,
  forbiddenMessage,
  mayReadPath,
  otherWriteRefusal,
  ownStudentIds,
  pathKind,
  readsEindtermen,
  roleVak,
  type Login,
  type PathKind,
  rttiTemplateVak,
  scoreFile,
  strList,
  teacherMayWrite,
  type ExamLike,
  type GroupLike,
} from '../../domain/rights';

const NO_GAST_AI = 'Een gast kan de AI-assistent niet gebruiken.';

/** As `Access::needs_content`: the read rule of `kind` depends on what is in the file. */
const needsContent = (kind: PathKind, role: string | null): boolean =>
  kind.kind === 'exam' ||
  kind.kind === 'group' ||
  kind.kind === 'rubric' ||
  (kind.kind === 'opdracht' && kind.json && role?.startsWith('gast:') === true);

/** A user record as the mock stores it. */
export type UserRecord = Record<string, unknown> & { id: string };

/** What the rights read of the mock backend: the login and the virtual files. */
export interface RightsHost {
  /** The login and its role: `docent`, `docent:<vak>`, `bestuur:<vak>`, `beheer`, `gast:<vak>`. */
  session(): Login | null;
  readText(relPath: string): string | null;
  jsonFilesIn(dirRelPath: string): { name: string; data: Json }[];
}

const forbidden = (message: string) => backendError('forbidden', message);
const guestReadOnly = () =>
  backendError('read_only', 'Een gast kan niets wijzigen.', { found: 'gast' });
const isGast = (role: string | null) => role?.startsWith('gast:') === true;
const DEACTIVATED = 'Deze gebruiker is gedeactiveerd.';
const NO_VAK = 'Log opnieuw in en kies je vak: deze inlog kent je vak niet.';

export class MockRights {
  constructor(private readonly host: RightsHost) {}

  // ── The session (`Access`, `rights::effective_role`) ──────────────────────

  /**
   * As `rights::effective_role`, worked out per call: a bestuur or beheer role the user lost
   * since the login falls back to docent; null for a deactivated user, or without a login.
   */
  role(): string | null {
    const session = this.host.session();
    if (!session) return null;
    const vak = roleVak(session.role);
    const roles = [session.role, ...(vak ? [`docent:${vak}`] : []), 'docent'];
    return roles.find((r) => this.roleAllowed(session.userId, r)) ?? null;
  }

  /** As `Access::require_login`: any login whose role holds now. Returns the login. */
  requireLogin(): Login {
    const session = this.host.session();
    const role = this.role();
    if (!session || role === null) throw forbidden('Niet ingelogd.');
    return { userId: session.userId, role };
  }

  /** As `Access::require_admin`: the login's role is `beheer` and still holds. Returns the id. */
  requireAdmin(): string {
    const { userId, role } = this.requireLogin();
    if (role !== 'beheer') throw forbidden('Alleen de beheerder mag dit.');
    return userId;
  }

  /** As `Access::require_vak`: the login vak, or the admin. */
  requireVak(vak: string): void {
    const { role } = this.requireLogin();
    if (role !== 'beheer' && roleVak(role)?.toLowerCase() !== vak.toLowerCase())
      throw forbidden('Dit vak hoort niet bij je inlog.');
  }

  /** As `Access::check_eindtermen_read`: the sectie that has the vak, or the admin. */
  requireEindtermen(vak: string): void {
    if (!readsEindtermen(this.requireLogin().role, vak, this.vakSchool()))
      throw forbidden('Dit vak hoort niet bij je inlog.');
  }

  /** As `Access::require_bestuur_or_admin`. */
  requireBestuurOrAdmin(): void {
    const { role } = this.requireLogin();
    if (role !== 'beheer' && !role.startsWith('bestuur:'))
      throw forbidden('Alleen de sectievoorzitter, de sectiesecretaris of de beheerder mag dit.');
  }

  /** As `Access::require_ai`: any login but a gast. */
  requireAi(): void {
    if (isGast(this.requireLogin().role)) throw forbidden(NO_GAST_AI);
  }

  /** As `rights::check_own_ai_data` (decision 233: a gast has none). */
  requireOwnAi(gebruiker: string): void {
    const session = this.host.session();
    if (isGast(session?.role ?? null)) throw forbidden(NO_GAST_AI);
    if (session?.userId !== gebruiker)
      throw forbidden('Alleen je eigen AI-gegevens zijn te openen.');
  }

  /**
   * As `Access::may_see_change`: whether the login hears of `change` (`data:changed`). A file
   * whose rule needs its content is read now; not readable: only the admin.
   */
  maySeeChange(change: DataChange): boolean {
    const session = this.host.session();
    const role = this.role();
    const login = session && role !== null ? { userId: session.userId, role } : null;
    const kind = pathKind(change.relPath);
    if (kind.kind === 'berichten') {
      if (!login || isGast(role)) return false;
      const [dir = '', file] = change.relPath.toLowerCase().split('/');
      return dir !== 'berichten-gelezen' || file === `${login.userId}.json`.toLowerCase();
    }
    let content: unknown = null;
    if (change.kind !== 'deleted' && needsContent(kind, role)) {
      content = this.json(change.relPath);
      if (content === null) return role === 'beheer';
    }
    return mayReadPath(
      login,
      change.relPath,
      content,
      () => this.vakkenOf(change.relPath),
      this.vakSchool(),
    );
  }

  /** As `Access::visible_unreadable`: the paths of files that do not open, for this login. */
  visibleUnreadable(paths: readonly string[]): string[] {
    const login = this.requireLogin();
    return paths.filter((p) =>
      needsContent(pathKind(p), login.role)
        ? login.role === 'beheer'
        : mayReadPath(login, p, null, () => this.vakkenOf(p), this.vakSchool()),
    );
  }

  // ── Reads and writes ──────────────────────────────────────────────────────

  private json(relPath: string): unknown {
    try {
      return JSON.parse(this.host.readText(relPath) ?? 'null') as unknown;
    } catch {
      return null;
    }
  }

  /** The `vakken` of the opdracht a file belongs to; null without a readable `opdracht.json`. */
  private vakkenOf(relPath: string): string[] | null {
    const k = pathKind(relPath);
    const o = k.kind === 'opdracht' ? this.json(`opdrachten/${k.id}/opdracht.json`) : null;
    return o === null ? null : strList((o as { vakken?: unknown }).vakken);
  }

  /**
   * The role that may write, as the core's `writer` for a login: a refusal, or the role. A gast
   * is refused before (`read_only`).
   */
  private writer(): { role: string; refusal: null } | { role: null; refusal: string } {
    const role = this.role();
    if (role === null) return { role, refusal: DEACTIVATED };
    if (role === 'docent') return { role: null, refusal: NO_VAK };
    return { role, refusal: null };
  }

  /** As `Access::check_text_read` (step 55a.3): only an opdracht's files, by the read rules. */
  refuseText(relPath: string): void {
    const k = pathKind(relPath);
    if (k.kind !== 'opdracht' || k.json)
      throw forbidden('Alleen bestanden van een opdracht worden als tekst gelezen.');
    this.refuseRead(relPath, null);
  }

  /** As the shell's `readable`: the generic methods refuse `berichten/` (step 48). */
  refuseBerichten(relPath: string): void {
    if (berichten.isBerichtenPath(relPath))
      throw forbidden('Berichten worden alleen via het berichtenpaneel gelezen.');
  }

  /**
   * The core's score lock (`rights::check_json_write`, step 35): a refusal message, or null.
   * Unlike the core, the mock lets a write without a login through (unit tests write scores
   * without logging in).
   */
  writeGuard(relPath: string, data: Json): string | null {
    if (berichten.isBerichtenPath(relPath))
      return 'Berichten worden alleen via het berichtenpaneel geschreven.';
    if (/^aanwezigheid\//i.test(relPath))
      return 'Aanwezigheid wordt alleen door Maatwerk zelf geschreven.';
    if (relPath.toLowerCase() === 'instellingen.json') return this.settingsGuard();
    if (/^gebruikers\/[^/]+\.json$/i.test(relPath)) return this.userGuard(relPath, data);
    const rttiVak = rttiTemplateVak(relPath);
    if (rttiVak) return this.rttiGuard(rttiVak);
    const opd = /^opdrachten\/([^/]+)\/(.+)$/i.exec(relPath);
    if (opd) return this.opdrachtGuard(opd[1]!, /^opdracht\.json$/i.test(opd[2]!) ? data : null);
    const parts = scoreFile(relPath);
    if (!parts) return this.otherWriteGuard(relPath, data);
    const userId = this.host.session()?.userId;
    if (!userId) return null;
    const [year, vak, student] = parts;
    const { role, refusal } = this.writer();
    if (refusal !== null) return refusal;
    if (role === 'beheer') return null;
    // Step 55a.3: only scores of the login vak (any case, review 35-36 n4).
    if (roleVak(role)?.toLowerCase() !== vak.toLowerCase())
      return `Je bent ingelogd voor een ander vak: log in voor ${vak} om deze scores te wijzigen.`;
    if (role.startsWith('bestuur:')) return null;
    const readJson = (rel: string) => this.json(rel) as Record<string, unknown> | null;
    const groups = this.host.jsonFilesIn(`${year}/groups`).map((f) => f.data as GroupLike);
    const ok = teacherMayWrite(
      student,
      readJson(relPath),
      (data ?? null) as Record<string, unknown> | null,
      {
        own: (exam) => ownStudentIds(groups, vak, userId, exam),
        exam: (id) =>
          /^[\w-]+$/.test(id) ? (readJson(`${year}/exams/${id}.json`) as ExamLike | null) : null,
        record: (id) => readJson(`${year}/scores/${vak}/${id}.json`),
      },
    );
    return ok ? null : forbiddenMessage(student, ownStudentIds(groups, vak, userId).has(student));
  }

  /**
   * As `rights::access::check_other_write` (step 55a.3): school, students, groups, exams,
   * rubrics, observaties, photos, config. Without a login the mock lets it through (test
   * seeding; the core refuses it).
   */
  private otherWriteGuard(relPath: string, next: Json | null): string | null {
    const userId = this.host.session()?.userId;
    if (!userId) return null;
    const { role, refusal } = this.writer();
    if (refusal !== null) return refusal;
    return otherWriteRefusal(
      { userId, role },
      pathKind(relPath),
      this.json(relPath),
      next,
      this.vakSchool(),
    );
  }

  readUserOrNull(userId: string): UserRecord | null {
    try {
      return this.readUser(userId);
    } catch {
      return null;
    }
  }

  /** As `Access::may_read`, after a login (also of a user deactivated since). */
  mayRead(relPath: string, value: unknown): boolean {
    const session = this.host.session();
    if (!session) return true;
    const role = this.role();
    const login = role === null ? null : { userId: session.userId, role };
    return mayReadPath(login, relPath, value, () => this.vakkenOf(relPath), this.vakSchool());
  }

  /** `check_read`: the core's refusal of a read. */
  refuseRead(relPath: string, value: unknown): void {
    if (!this.mayRead(relPath, value))
      throw forbidden(
        this.role() === null ? 'Niet ingelogd.' : 'Dit mag je met je inlog niet lezen.',
      );
  }

  /** As `Access::check_opdracht_read`: every vak's, for a gast only its own (decision 136). */
  refuseOpdrachtRead(id: string): void {
    this.refuseRead(`opdrachten/${id}/opdracht.typ`, null);
  }

  /**
   * `rights::check_opdracht_folder` and the `vakken` check of `check_json_write` (step 50,
   * decision 136): a docent or bestuur changes only opdrachten of the login vak; the admin every
   * one. `next`: the new `opdracht.json` (null for a delete or another file of the folder). As
   * the score lock, the mock lets a write without a login through.
   */
  opdrachtGuard(id: string, next: Json | null): string | null {
    if (!this.host.session()) return null;
    const role = this.role();
    if (role === null) return DEACTIVATED;
    if (role === 'beheer') return null;
    const vak = roleVak(role);
    if (!vak) return 'Log opnieuw in om opdrachten te wijzigen (de inlog kent je vak niet).';
    const vakken = (v: unknown) => strList((v as { vakken?: unknown } | null)?.vakken);
    const old = this.json(`opdrachten/${id}/opdracht.json`);
    if (old !== null && !vakkenFit(vakken(old), vak, this.vakSchool()))
      return 'Deze opdracht hoort bij een ander vak. Kopieer hem naar je eigen vak om hem te wijzigen.';
    if (next !== null && !vakkenFit(vakken(next), vak, this.vakSchool()))
      return 'Een opdracht moet bij je eigen vak horen: kies dat vak bij Vakken.';
    return null;
  }

  /** The folder guard of the opdracht commands (writes into `opdrachten/<id>/`). */
  refuseOpdrachtFolder(id: string): void {
    if (isGast(this.role())) throw guestReadOnly();
    const refusal = this.opdrachtGuard(id, null);
    if (refusal) throw forbidden(refusal);
  }

  /**
   * `rights::check_settings_write` (step 55a.3): only the admin changes `instellingen.json`.
   * As the score lock, the mock lets a write without a login through.
   */
  private settingsGuard(): string | null {
    if (!this.host.session()) return null;
    const { role, refusal } = this.writer();
    if (refusal !== null) return refusal;
    return role === 'beheer'
      ? null
      : 'Alleen de beheerder mag de instellingen wijzigen (ook de cijfergemiddelden, Instellingen › Cijfergemiddelden).';
  }

  /**
   * `rights::check_rtti_write` (step 45, decision 96): the RTTI uitleg of a vak is written by its
   * sectievoorzitter or -secretaris or the admin. As the score lock, no login lets it through.
   */
  private rttiGuard(vak: string): string | null {
    if (!this.host.session()) return null;
    const role = this.role();
    const allowed =
      role === 'beheer' ||
      role?.toLowerCase() === `bestuur:${sectieOf(vak, this.vakSchool()) ?? vak}`;
    return allowed
      ? null
      : 'Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de RTTI ' +
          'uitleg en het leeradvies (Instellingen › RTTI uitleg).';
  }

  /**
   * `rights::check_user_write` (step 44c): only the admin adds a gebruiker or changes the fields
   * the admin sets. As the score lock, the mock lets a write without a login through.
   */
  private userGuard(relPath: string, data: Json): string | null {
    const userId = this.host.session()?.userId;
    if (!userId) return null;
    const old = this.json(relPath) as Record<string, unknown> | null;
    const next = data as Record<string, unknown> | null;
    const value = (o: Record<string, unknown> | null, f: string) => JSON.stringify(o?.[f] ?? null);
    // Review 44c M2: the PIN fields change only through the PIN flows, for anyone.
    if (next !== null && PIN_USER_FIELDS.some((f) => value(old, f) !== value(next, f)))
      return 'De pincode wijzig je alleen via het inlogscherm of met Pincode resetten.';
    const flag = adminFlagRefusal(relPath, old, next);
    if (flag) return flag;
    const role = this.role();
    if (role === 'beheer') return null;
    const own = relPath.replace(/^gebruikers\//i, '').replace(/\.json$/i, '') === userId;
    const same =
      old !== null &&
      ADMIN_USER_FIELDS.every((f) => JSON.stringify(old[f]) === JSON.stringify(next?.[f]));
    return own && same && role !== null && !isGast(role)
      ? null
      : 'Alleen de beheerder mag gebruikers toevoegen, verwijderen of hun gegevens wijzigen (Beheer › Gebruikers).';
  }

  /** `school.json` as the vak functions read it. */
  vakSchool(): VakSchool {
    return this.schoolJson() as VakSchool;
  }

  /** As `vakken::model::sectie_keys`: the secties of a 1.3 school, else the four of before. */
  sectieKeys(): string[] {
    const school = this.schoolJson();
    const keys = school.vakken === undefined ? [] : Object.keys(school.secties ?? {});
    return keys.length ? keys : ['nat', 'bio', 'schk', 'wi'];
  }

  schoolJson(): {
    vakken?: unknown;
    secties?: Record<string, { voorzitter?: string; secretaris?: string; gast?: boolean }>;
  } {
    try {
      return JSON.parse(this.host.readText('school.json') ?? '{}');
    } catch {
      return {};
    }
  }

  /** As `rights::role_allowed`. */
  roleAllowed(userId: string, role: string): boolean {
    const [kind, vak] = role.split(':');
    if (kind === 'gast')
      return userId === `gast-${vak}` && this.schoolJson().secties?.[vak ?? '']?.gast === true;
    const user = this.readUserOrNull(userId);
    if (!user || user.actief === false) return false;
    if (role === 'beheer') return user.isAdmin === true;
    if (kind === 'bestuur') return !!vak && bestuurOf(this.schoolJson(), vak).includes(userId);
    if (kind !== 'docent') return false;
    return !vak || strList(user.vakken).some((v) => v.toLowerCase() === vak.toLowerCase());
  }

  readUser(userId: string): UserRecord {
    if (!/^[A-Za-z0-9_-]+$/.test(userId))
      throw backendError('invalid_path', `invalid path ${userId}`);
    const text = this.host.readText(`gebruikers/${userId}.json`);
    if (text === null) throw backendError('not_found', `not found: gebruikers/${userId}.json`);
    return JSON.parse(text) as UserRecord;
  }
}
