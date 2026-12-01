// SPDX-License-Identifier: AGPL-3.0-or-later

/** Who is logged in, in which vak, and the year list; the sync getters of config and school. */

import { currentSchoolYear } from '../domain/ids';
import { savedActiveYear } from '../domain/preferences';
import { cache, cachedFile, changed } from './cache';
import type { ActiveRole, Config, School, User } from './types';

let years: string[] | null = null;
let activeSubject: string | null = null;
let activeUser: User | null = null;
let activeRole: ActiveRole | null = null;

// ── Paths ──────────────────────────────────────────────────────────────────
export const ypStudents = (year: string) => `${year}/students-${year}.json`;
export const ypExam = (year: string, id: string) => `${year}/exams/${id}.json`;
export const ypGroup = (year: string, id: string) => `${year}/groups/${id}.json`;
export const ypObs = (id: string) => `observaties/${id}.json`;
export const ypRubric = (id: string) => `rubrics/${id}.json`;
export const ypScore = (year: string, subject: string, id: string) =>
  `${year}/scores/${subject}/${id}.json`;
/** One folder per opdracht (C14): opdracht.json with main.typ, opdracht.typ, lib.typ, images/. */
export const ypOpdracht = (id: string) => `opdrachten/${id}/opdracht.json`;

// ── Year list ──────────────────────────────────────────────────────────────
export function listYearsSync(): string[] {
  return years ?? [];
}

export function setYears(list: string[]): void {
  years = list;
}

/** Adds a year folder made since the list was read (newest first). */
export function addYear(year: string): void {
  if (years && !years.includes(year)) {
    years.push(year);
    years.sort((a, b) => b.localeCompare(a));
  }
}

// ── Active subject and user ────────────────────────────────────────────────
export function getActiveSubject(): string | null {
  return activeSubject;
}

export function setActiveSubject(subject: string | null): void {
  activeSubject = subject;
}

export function getActiveUser(): User | null {
  return activeUser;
}

export function setActiveUser(user: User | null, role: ActiveRole | null = null): void {
  activeUser = user;
  activeRole = user ? role : null;
}

/** Replaces the active user's record (a save of their own file) and counts it as a change. */
export function replaceActiveUser(user: User): void {
  activeUser = user;
  changed();
}

export function getActiveRole(): ActiveRole | null {
  return activeRole;
}

export function isAdminActive(): boolean {
  return activeUser?.isAdmin === true;
}

/**
 * Logged in as sectievoorzitter or sectiesecretaris of `vak` (decisions 13, 80), and still
 * named so in school.json: an admin's change takes effect at once, as in the core (7b n4).
 */
export function isSectiebestuurActive(vak: string | null | undefined): boolean {
  if (!vak || activeRole?.bestuur !== vak || !activeUser) return false;
  const id = activeUser.id;
  return voorzitterOf(vak) === id || secretarisOf(vak) === id;
}

/** Logged in as the gast of a sectie (step 36): reads everything of the vak, writes nothing. */
export function isGast(): boolean {
  return Boolean(activeRole?.gast);
}

/** `school.json` `secties.<vak>.gast` (step 36): the vak's login list shows a Gast. */
export function gastEnabled(vak: string): boolean {
  return getSchoolSync().secties?.[vak]?.gast === true;
}

/** The teacher assigned as sectievoorzitter of `vak` in school.json, or null. */
export function voorzitterOf(vak: string): string | null {
  return getSchoolSync().secties?.[vak]?.voorzitter ?? null;
}

/** The teacher assigned as sectiesecretaris of `vak` in school.json, or null (step 35). */
export function secretarisOf(vak: string): string | null {
  return getSchoolSync().secties?.[vak]?.secretaris ?? null;
}

/** The users loaded by `loadUsers` (the login screen loads them first), or null. */
export function getUsersSync(): User[] | null {
  return cache.users.get() ?? null;
}

// ── Config and school ──────────────────────────────────────────────────────
// The active school year is the logged-in teacher's own (F-21, quirk D7, stored in their user
// file); else config.json's (the reference never wrote it), else the current school year.
export function withActiveYear(cfg: Partial<Config> | null | undefined): Config {
  const own = savedActiveYear(activeUser);
  if (own) return { ...cfg, activeYear: own };
  return cfg?.activeYear ? (cfg as Config) : { ...cfg, activeYear: currentSchoolYear() };
}

export function getConfigSync(): Config {
  return withActiveYear(cachedFile<Partial<Config> | null>('config.json'));
}

export function getSchoolSync(): School {
  return cachedFile<School | null>('school.json') ?? {};
}
