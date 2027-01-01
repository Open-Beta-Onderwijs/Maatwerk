// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The Store: the UI's data access layer over the bridge (cache, safe writes, external changes).
 *
 * File layout (docs/archive/phase-2/reference/data-files-v2.md, format v3):
 *
 *   data/
 *   ├── config.json, school.json, instellingen.json
 *   ├── gebruikers/<userId>.json
 *   ├── observaties/<obsId>.json, rubrics/<id>.json
 *   ├── opdrachten/<id>/                     opdracht.json, main.typ, opdracht.typ, lib.typ, images/
 *   └── YYYY-YYYY/
 *       ├── students-YYYY-YYYY.json
 *       ├── exams/<examId>.json, groups/<groupId>.json
 *       └── scores/<vak>/<studentId>.json
 *
 * The subject field inside each JSON file is authoritative (not derived from the path). Students
 * and score files pass through domain/v2.ts on every read and write. Pure helpers (names, ids,
 * grade rules) are imported from `domain/` directly, not through the Store (step 44).
 */

import { currentGeneration } from './cache';
import * as catalog from './catalog';
import * as eindtermen from './eindtermen';
import * as exams from './exams';
import { applyExternalChange } from './external';
import * as groups from './groups';
import * as io from './io';
import * as opdrachten from './opdrachten';
import * as scores from './scores';
import * as session from './session';
import * as users from './users';
import * as years from './years';

export { SAVE_FAILED } from './io';
export type { ActiveRole, Config, FilterState, School, StoreError, User } from './types';
export type { ChangeType, ExternalChange } from './external';
export type { GroupDelta } from './groups';

export const Store = {
  applyExternalChange,
  /** Grows whenever cached data changes (own writes, external changes). */
  generation: currentGeneration,

  // Start-up, session and roles
  preload: years.preload,
  initSubject: years.initSubject,
  loadYear: years.loadYear,
  reloadSchoolAndExams: years.reloadSchoolAndExams,
  listYearsSync: session.listYearsSync,
  getConfigSync: session.getConfigSync,
  getConfig: users.getConfig,
  getActiveSubject: session.getActiveSubject,
  setActiveSubject: session.setActiveSubject,
  getActiveUser: session.getActiveUser,
  setActiveUser: session.setActiveUser,
  getActiveRole: session.getActiveRole,
  isAdminActive: session.isAdminActive,
  isSectiebestuurActive: session.isSectiebestuurActive,
  isGast: session.isGast,
  gastEnabled: session.gastEnabled,
  voorzitterOf: session.voorzitterOf,
  secretarisOf: session.secretarisOf,
  saveLastSession: users.saveLastSession,
  loadLastSession: users.loadLastSession,
  saveFilterState: users.saveFilterState,
  loadFilterState: users.loadFilterState,

  // Users, school, instellingen
  loadUsers: users.loadUsers,
  getUsersSync: session.getUsersSync,
  upsertUser: users.upsertUser,
  cacheUser: users.cacheUser,
  savePreferences: users.savePreferences,
  saveOwnPhoto: users.saveOwnPhoto,
  forgetFile: users.forgetFile,
  loadSchool: users.loadSchool,
  getSchoolSync: session.getSchoolSync,
  updateSchool: users.updateSchool,
  invalidateSchool: users.invalidateSchool,
  loadInstellingen: users.loadInstellingen,
  saveInstellingen: users.saveInstellingen,
  loadVersioned: io.loadVersioned,
  saveVersioned: io.saveVersioned,

  // Students and groups
  getStudents: groups.getStudents,
  getStudentsSync: groups.getStudentsSync,
  upsertStudent: groups.upsertStudent,
  upsertStudents: groups.upsertStudents,
  deleteStudent: groups.deleteStudent,
  getGroups: groups.getGroups,
  getGroupsSync: groups.getGroupsSync,
  upsertGroup: groups.upsertGroup,
  upsertGroups: groups.upsertGroups,
  saveGroupDeltas: groups.saveGroupDeltas,
  deleteGroup: groups.deleteGroup,

  // Exams
  getExams: exams.getExams,
  getExamsSync: exams.getExamsSync,
  upsertExam: exams.upsertExam,
  saveExamFamily: exams.saveExamFamily,
  setExamNTerm: exams.setExamNTerm,
  setExamNormWaarde: exams.setExamNormWaarde,
  setExamOpdrachten: exams.setExamOpdrachten,
  deleteExam: exams.deleteExam,
  getResitsSync: exams.getResitsSync,
  examHasResits: exams.examHasResits,

  // Scores
  preloadScores: scores.preloadScores,
  getStudentScores: scores.getStudentScores,
  updateStudentScores: scores.updateStudentScores,
  setScore: scores.setScore,
  setGradeOverride: scores.setGradeOverride,
  updateOverride: scores.updateOverride,
  setObservation: scores.setObservation,
  removeObsFromExamScores: scores.removeObsFromExamScores,
  removeStudentExamData: scores.removeStudentExamData,
  studentHasExamData: scores.studentHasExamData,
  examHasScores: scores.examHasScores,
  highestEnteredScores: scores.highestEnteredScores,
  apartOverschreven: scores.apartOverschreven,
  studentsWithDataFor: scores.studentsWithDataFor,
  studentsWithDataAnyYear: scores.studentsWithDataAnyYear,
  getStudentHistory: scores.getStudentHistory,
  computeBestGradeMap: scores.computeBestGradeMap,
  /** examResults, memoised per (record, exam) for the list screens (Step 7c). */
  examResults: scores.examResultsMemo,

  // Observaties and rubrics
  getObservaties: catalog.getObservaties,
  getObservatiesSync: catalog.getObservatiesSync,
  upsertObservation: catalog.upsertObservation,
  deleteObservation: catalog.deleteObservation,
  reloadObservaties: catalog.reloadObservaties,
  loadObsUsage: catalog.loadObsUsage,
  obsUsageIncomplete: catalog.obsUsageIncomplete,
  obsIsUsedInAnyExam: catalog.obsIsUsedInAnyExam,
  obsIsUsedInAnyRubric: catalog.obsIsUsedInAnyRubric,
  obsLinkScopes: catalog.obsLinkScopes,
  getRubrics: catalog.getRubrics,
  getRubricsSync: catalog.getRubricsSync,
  upsertRubric: catalog.upsertRubric,
  deleteRubric: catalog.deleteRubric,
  rubricUsage: catalog.rubricUsage,

  // Opdrachten
  getOpdrachten: opdrachten.getOpdrachten,
  getOpdrachtenSync: opdrachten.getOpdrachtenSync,
  upsertOpdracht: opdrachten.upsertOpdracht,
  createOpdracht: opdrachten.createOpdracht,
  newOpdrachtId: opdrachten.newOpdrachtId,
  copyOpdracht: opdrachten.copyOpdracht,
  copyOpdrachtVersions: opdrachten.copyOpdrachtVersions,
  addOpdrachtVersion: opdrachten.addOpdrachtVersion,
  deleteOpdracht: opdrachten.deleteOpdracht,
  opdrachtMatchesExam: opdrachten.opdrachtMatchesExam,
  getOpdrachtCoupling: opdrachten.getOpdrachtCoupling,
  getOpdrachtCijferCards: opdrachten.getOpdrachtCijferCards,
  getOpdrachtVraagCards: opdrachten.getOpdrachtVraagCards,
  getOpdrachtAssignments: opdrachten.getOpdrachtAssignments,

  // Eindtermen
  updateEindtermen: eindtermen.updateEindtermen,
  updateLeerlijn: eindtermen.updateLeerlijn,
  wijzigEindtermen: eindtermen.wijzigEindtermen,
  eersteEindtermen: eindtermen.eersteEindtermen,
  catalogusIds: eindtermen.catalogusIds,
  lijstVersie: eindtermen.lijstVersie,
};
