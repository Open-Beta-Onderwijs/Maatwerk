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
export function asCommandError(error: unknown): CommandError | null {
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
 * `read_only` by code, a tampered file as Dutch text, else the message (a core refusal's
 * Dutch text, e.g. a `forbidden` score write, step 35).
 */
export function refusalReason(error: unknown): string {
  const code = errorCode(error);
  if (code === 'conflict' || code === 'locked' || code === 'read_only') return code;
  if (code === 'tampered') return TAMPERED_SAVE_REASON;
  return error instanceof Error ? error.message : String(error);
}
