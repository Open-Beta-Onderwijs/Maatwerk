// SPDX-License-Identifier: AGPL-3.0-or-later

// The one error every backend method rejects with: Rust's `{ code, message, details }`
// (src-tauri/src/error.rs, ADR-0002 section 2). The mock throws the same class.

import type { CommandError, ErrorCode } from './bindings';
import { TAMPERED_SAVE_REASON } from '../domain/tampered';

export type { ErrorCode } from './bindings';
export type ErrorDetails = CommandError['details'];

/** A rejected backend call, with the stable code from Rust. */
export class BackendError extends Error {
  readonly code: ErrorCode | 'unknown';
  readonly details: ErrorDetails;

  constructor(error: unknown) {
    const typed = asCommandError(error);
    super(typed ? typed.message : String(error));
    this.name = 'BackendError';
    this.code = typed?.code ?? 'unknown';
    this.details = typed?.details ?? {};
  }
}

/** A BackendError built here (the mock, checks before a call). */
export function backendError(
  code: ErrorCode,
  message: string,
  details: ErrorDetails = {},
): BackendError {
  return new BackendError({ code, message, details });
}

/** Framework failures (bad arguments, unknown command) reject with a string, not our shape. */
function asCommandError(error: unknown): CommandError | null {
  if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error) {
    return error as CommandError;
  }
  return null;
}

/** The error's code when it is a backend error (also a plain `{ code }`), else null. */
export function errorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

/** The data folder cannot be used at all: never hidden behind a fallback (review 4b m5). */
export function isUnusableFolder(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'unsupported_schema' || code === 'unsupported_folder';
}

/**
 * For reads that may fail without stopping the screen (a photo, the year list, a cached file):
 * the value, or `fallback` when the call rejects. An unusable data folder still throws.
 */
export async function orFallback<T, F>(
  call: Promise<T>,
  fallback: F,
  what: string,
): Promise<T | F> {
  try {
    return await call;
  } catch (e) {
    if (isUnusableFolder(e)) throw e;
    console.warn(`[${what}]`, e instanceof Error ? e.message : e);
    return fallback;
  }
}

/**
 * Why the backend refused a write, as the store reports it: `conflict`, `locked` and
 * `read_only` by code, a tampered file as Dutch text, else `userMessage` (a core refusal's
 * Dutch text, e.g. a `forbidden` score write, step 35).
 */
export function refusalReason(error: unknown): string {
  const code = errorCode(error);
  if (code === 'conflict' || code === 'locked' || code === 'read_only') return code;
  if (code === 'tampered') return TAMPERED_SAVE_REASON;
  // Never the backend's English message, which may name a data path (review 1.0 M9).
  return userMessage(error);
}

/** Codes whose message the core already writes in Dutch for the teacher (error.rs). */
const DUTCH_CODES = new Set(['forbidden', 'edit_locked', 'unsupported_folder', 'invalid_argument']);

/** The teacher's text per code; the backend's own message is English (error.rs). */
const CODE_TEXT: Record<string, string> = {
  conflict: 'Dit is intussen door een collega gewijzigd. Sluit het venster en open het opnieuw.',
  locked: 'Het bestand is op dit moment in gebruik. Probeer het zo opnieuw.',
  read_only:
    'Deze versie van Maatwerk is te oud voor deze gegevens. Installeer de nieuwe versie van ' +
    'Maatwerk.',
  tampered: TAMPERED_SAVE_REASON.charAt(0).toUpperCase() + TAMPERED_SAVE_REASON.slice(1),
  io:
    'Het bestand kon niet worden gelezen of opgeslagen. Controleer of de gegevensmap ' +
    'bereikbaar is en probeer het opnieuw.',
  not_found: 'Het bestand bestaat niet (meer).',
  corrupt_json: 'Het bestand is onleesbaar.',
  invalid_path: 'Deze bestandsnaam of map is niet toegestaan.',
  unsupported_schema:
    'De gegevensmap is van een nieuwere versie van Maatwerk. Installeer de nieuwe versie van ' +
    'Maatwerk.',
  key_file:
    'De sleutel van de gegevensmap ontbreekt of hoort niet bij deze versie van Maatwerk. ' +
    'Vraag de beheerder.',
  migration: 'De gegevensmap kon niet worden bijgewerkt naar Maatwerk 1.3.',
  no_data_folder: 'Er is nog geen gegevensmap gekozen.',
};

/** For a failure without a text for the teacher (a bug, `internal`, a framework string). */
export const UNEXPECTED_MESSAGE = 'Er ging iets onverwachts mis. Probeer het opnieuw.';

/** The gast's read-only refusal (`details.found` is `gast`). */
const GAST_TEXT = 'Je bent ingelogd als gast en kunt alleen lezen.';

/**
 * The Dutch text to show the teacher for a failure (review 1.0 M9, 08 m1): per `code` for a
 * backend error (whose message is English and may name a data path), the core's own text for
 * the codes it writes in Dutch, a Typst compile's diagnostics, a refused Store write's reason,
 * the message of the UI's own `Error`s, else a general text. What is replaced is logged.
 */
export function userMessage(error: unknown): string {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : null;
  if (code === 'save_failed') {
    // A Store write the backend refused: `reason` is a code or the refusal's own text.
    const reason = (error as { reason?: unknown }).reason;
    if (typeof reason === 'string' && reason) return CODE_TEXT[reason] ?? reason;
    return UNEXPECTED_MESSAGE;
  }
  if (code && (DUTCH_CODES.has(code) || code === 'typst') && message) return message;
  if (code === 'read_only') {
    if ((error as { details?: ErrorDetails }).details?.found === 'gast') return GAST_TEXT;
    // The Store's read-only error already carries Dutch text (services/read-only.ts).
    if (!(error instanceof BackendError) && message) return message;
  }
  if (code && code in CODE_TEXT) {
    if (code !== 'conflict' && code !== 'read_only') console.warn(`[${code}]`, message);
    return CODE_TEXT[code]!;
  }
  // The UI's own errors (the Store's `refused`, a check before a call) are written for the
  // teacher; a TypeError and the like, `internal` and a framework string are not.
  if (error instanceof Error && error.name === 'Error' && message) return message;
  console.warn('[unexpected]', error);
  return UNEXPECTED_MESSAGE;
}
