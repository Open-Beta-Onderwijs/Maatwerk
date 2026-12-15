// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock backend's rights (split out of `mock-api.ts`, review 1.0 M12): the read rules, the
// write guards and the session checks of `maatwerk_core::rights` and the shell, on the mock's
// virtual data folder. `MockApi` owns the files and the login; this class reads them through
// `RightsHost`.

import { ADMIN_USER_FIELDS, PIN_USER_FIELDS } from '../../domain/gebruikers';
import type { Json } from '../api';
import { backendError } from '../errors';
import * as berichten from './mock-berichten';
import { vakkenFit } from '../../domain/vakken';
import {
  bestuurOf,
  forbiddenMessage,
  mayReadPath,
  otherWriteRefusal,
  ownStudentIds,
  pathKind,
  type Login,
  rttiTemplateVak,
  scoreFile,
  teacherMayWrite,
  type ExamLike,
  type GroupLike,
} from '../../domain/rights';

/** A user record as the mock stores it. */
export type UserRecord = Record<string, unknown> & { id: string };

/** What the rights read of the mock backend: the login and the virtual files. */
export interface RightsHost {
  /** The logged-in user, or null. */
  userId(): string | null;
  /** The role of the login (step 35): `docent`, `bestuur:<vak>`, `beheer` or `gast:<vak>`. */
  role(): string | null;
  readText(relPath: string): string | null;
  jsonFilesIn(dirRelPath: string): { name: string; data: Json }[];
}

export class MockRights {
  constructor(private readonly host: RightsHost) {}

  /** As the shell's `text_readable` (step 55a.3): only an opdracht's files, by the read rules. */
  refuseText(relPath: string): void {
    const k = pathKind(relPath);
    if (k.kind !== 'opdracht' || k.json)
      throw backendError(
        'forbidden',
        'Alleen bestanden van een opdracht worden als tekst gelezen.',
      );
    this.refuseRead(relPath, null);
  }

  /** As the shell's `readable`: the generic methods refuse `berichten/` (step 48). */
  refuseBerichten(relPath: string): void {
    if (berichten.isBerichtenPath(relPath))
      throw backendError('forbidden', 'Berichten worden alleen via het berichtenpaneel gelezen.');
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
    const userId = this.host.userId();
    if (!parts) return this.otherWriteGuard(relPath, data);
    if (!userId) return null;
    const [year, vak, student] = parts;
    let user: UserRecord;
    try {
      user = this.readUser(userId);
    } catch {
      return 'Niet ingelogd.';
    }
    if (user.actief === false) return 'Deze gebruiker is gedeactiveerd.';
    const role = this.host.role() ?? (user.isAdmin === true ? 'beheer' : 'docent');
    if (role === 'beheer' && user.isAdmin === true) return null;
    // Step 55a.3: only scores of the login vak; a login without a vak changes none.
    const loginVak = /^(?:docent|bestuur):(.+)$/.exec(role)?.[1];
    if (!loginVak) return 'Log opnieuw in en kies je vak: deze inlog kent je vak niet.';
    if (loginVak.toLowerCase() !== vak.toLowerCase())
      return `Je bent ingelogd voor een ander vak: log in voor ${vak} om deze scores te wijzigen.`;
    // As the core: the role's vak, matching the path's in any case (review 35-36 n4); the
    // bestuur is looked up under the role's vak.
    const roleVak = /^bestuur:(.+)$/.exec(role)?.[1];
    if (
      roleVak !== undefined &&
      roleVak.toLowerCase() === vak.toLowerCase() &&
      bestuurOf(this.schoolJson(), roleVak).includes(userId)
    )
      return null;
    const readJson = (rel: string): Record<string, unknown> | null => {
      const text = this.host.readText(rel);
      if (text === null) return null;
      try {
        return JSON.parse(text) as Record<string, unknown>;
      } catch {
        return null;
      }
    };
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
    const userId = this.host.userId();
    if (!userId) return null;
    let user: UserRecord;
    try {
      user = this.readUser(userId);
    } catch {
      return 'Niet ingelogd.';
    }
    if (user.actief === false) return 'Deze gebruiker is gedeactiveerd.';
    const role = this.host.role() ?? (user.isAdmin === true ? 'beheer' : 'docent');
    if (role === 'docent') return 'Log opnieuw in en kies je vak: deze inlog kent je vak niet.';
    let old: unknown;
    try {
      old = JSON.parse(this.host.readText(relPath) ?? 'null');
    } catch {
      old = null;
    }
    return otherWriteRefusal({ userId, role }, pathKind(relPath), old, next);
  }

  /** The login for the read rules; null without one (the mock then reads everything: seeding). */
  readLogin(): Login | null {
    const userId = this.host.userId();
    if (!userId) return null;
    const role =
      this.host.role() ?? (this.readUserOrNull(userId)?.isAdmin === true ? 'beheer' : 'docent');
    return { userId, role };
  }

  readUserOrNull(userId: string): UserRecord | null {
    try {
      return this.readUser(userId);
    } catch {
      return null;
    }
  }

  /** As `Access::may_read`, after a login. */
  mayRead(relPath: string, value: unknown): boolean {
    const login = this.readLogin();
    if (!login) return true;
    return mayReadPath(login, relPath, value, () => {
      const id = pathKind(relPath);
      if (id.kind !== 'opdracht') return null;
      try {
        const o = JSON.parse(this.host.readText(`opdrachten/${id.id}/opdracht.json`) ?? 'null') as {
          vakken?: unknown;
        } | null;
        return Array.isArray(o?.vakken) ? o.vakken.map(String) : null;
      } catch {
        return null;
      }
    });
  }

  /** `check_read`: the core's refusal of a read. */
  refuseRead(relPath: string, value: unknown): void {
    if (!this.mayRead(relPath, value))
      throw backendError('forbidden', 'Dit mag je met je inlog niet lezen.');
  }

  /**
   * `rights::check_opdracht_folder` and the `vakken` check of `check_json_write` (step 50,
   * decision 136): a docent or bestuur changes only opdrachten of the login vak; the admin every
   * one. `next`: the new `opdracht.json` (null for a delete or another file of the folder). As
   * the score lock, the mock lets a write without a login through.
   */
  opdrachtGuard(id: string, next: Json | null): string | null {
    const userId = this.host.userId();
    if (!userId) return null;
    let user: UserRecord;
    try {
      user = this.readUser(userId);
    } catch {
      return 'Niet ingelogd.';
    }
    if (user.actief === false) return 'Deze gebruiker is gedeactiveerd.';
    const role = this.host.role() ?? (user.isAdmin === true ? 'beheer' : 'docent');
    if (role === 'beheer' && user.isAdmin === true) return null;
    const vak = /^(?:docent|bestuur):(.+)$/.exec(role)?.[1];
    if (!vak) return 'Log opnieuw in om opdrachten te wijzigen (de inlog kent je vak niet).';
    const vakken = (v: unknown) =>
      Array.isArray((v as { vakken?: unknown } | null)?.vakken)
        ? ((v as { vakken: unknown[] }).vakken.map(String) as string[])
        : [];
    const text = this.host.readText(`opdrachten/${id}/opdracht.json`);
    if (text !== null) {
      const old = (() => {
        try {
          return JSON.parse(text) as unknown;
        } catch {
          return null;
        }
      })();
      if (!vakkenFit(vakken(old), vak))
        return 'Deze opdracht hoort bij een ander vak. Kopieer hem naar je eigen vak om hem te wijzigen.';
    }
    if (next !== null && !vakkenFit(vakken(next), vak))
      return 'Een opdracht moet bij je eigen vak horen: kies dat vak bij Vakken.';
    return null;
  }

  /** The folder guard of the opdracht commands (writes into `opdrachten/<id>/`). */
  refuseOpdrachtFolder(id: string): void {
    const forbidden = this.opdrachtGuard(id, null);
    if (forbidden) throw backendError('forbidden', forbidden);
  }

  /**
   * `rights::check_settings_write` (step 55a.3): only the admin changes `instellingen.json`.
   * As the score lock, the mock lets a write without a login through.
   */
  private settingsGuard(): string | null {
    const userId = this.host.userId();
    if (!userId) return null;
    const admin = (() => {
      try {
        return this.host.role() === 'beheer' && this.roleAllowed(userId, 'beheer');
      } catch {
        return false;
      }
    })();
    return admin
      ? null
      : 'Alleen de beheerder mag de instellingen wijzigen (ook de cijfergemiddelden, Instellingen › Cijfergemiddelden).';
  }

  /**
   * `rights::check_rtti_write` (step 45, decision 96): the RTTI uitleg of a vak is written by its
   * sectievoorzitter or -secretaris or the admin. As the score lock, no login lets it through.
   */
  private rttiGuard(vak: string): string | null {
    const userId = this.host.userId();
    if (!userId) return null;
    const allowed = (() => {
      try {
        const role = this.host.role() ?? 'docent';
        if (role === 'beheer') return this.roleAllowed(userId, 'beheer');
        return role === `bestuur:${vak}` && this.roleAllowed(userId, role);
      } catch {
        return false;
      }
    })();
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
    const userId = this.host.userId();
    if (!userId) return null;
    const old = (() => {
      try {
        return JSON.parse(this.host.readText(relPath) ?? 'null') as Record<string, unknown> | null;
      } catch {
        return null;
      }
    })();
    const next = data as Record<string, unknown> | null;
    const value = (o: Record<string, unknown> | null, f: string) => JSON.stringify(o?.[f] ?? null);
    // Review 44c M2: the PIN fields change only through the PIN flows, for anyone.
    if (PIN_USER_FIELDS.some((f) => value(old, f) !== value(next, f)))
      return 'De pincode wijzig je alleen via het inlogscherm of met Pincode resetten.';
    const admin = (() => {
      try {
        return this.host.role() === 'beheer' && this.roleAllowed(userId, 'beheer');
      } catch {
        return false;
      }
    })();
    if (admin) return null;
    const own = relPath.replace(/^gebruikers\//i, '').replace(/\.json$/i, '') === userId;
    const same =
      old !== null &&
      ADMIN_USER_FIELDS.every((f) => JSON.stringify(old[f]) === JSON.stringify(next?.[f]));
    return own && same && this.host.role() !== 'gast' && !this.host.role()?.startsWith('gast')
      ? null
      : 'Alleen de beheerder mag gebruikers toevoegen, verwijderen of hun gegevens wijzigen (Beheer › Gebruikers).';
  }

  schoolJson(): {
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
    const user = this.readUser(userId);
    if (user.actief === false) return false;
    if (role === 'docent') return true;
    if (role === 'beheer') return user.isAdmin === true;
    const docentVak = /^docent:([\w-]+)$/.exec(role)?.[1]?.toLowerCase();
    if (docentVak)
      return (Array.isArray(user.vakken) ? user.vakken : []).some(
        (v) => String(v).toLowerCase() === docentVak,
      );
    const vak = /^bestuur:([\w-]+)$/.exec(role)?.[1];
    return !!vak && bestuurOf(this.schoolJson(), vak).includes(userId);
  }

  readUser(userId: string): UserRecord {
    if (!/^[A-Za-z0-9_-]+$/.test(userId))
      throw backendError('invalid_path', `invalid path ${userId}`);
    const text = this.host.readText(`gebruikers/${userId}.json`);
    if (text === null) throw backendError('not_found', `not found: gebruikers/${userId}.json`);
    return JSON.parse(text) as UserRecord;
  }

  requireAdmin(): string {
    const id = this.host.userId();
    if (!id) throw backendError('forbidden', 'Niet ingelogd.');
    const user = this.readUser(id);
    if (user.isAdmin !== true || user.actief === false) {
      throw backendError('forbidden', 'Alleen de beheerder mag dit.');
    }
    return id;
  }
}
