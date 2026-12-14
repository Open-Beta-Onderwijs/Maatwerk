// SPDX-License-Identifier: AGPL-3.0-or-later

// The messages between the editor iframe (editor.html) and the main window (modals/editor.ts).
// U10: typed, and no paths: the iframe names one of its opdracht's three files and the main
// window builds the path for the opdracht it opened; the image calls always use that opdracht.

import type { Suggestion } from '../domain/berichten';
import type { AiRequestMessage } from './ai-protocol';

/** The files of an opdracht folder the editor may read and write (C14, ADR-0002 5a). */
export const EDITOR_FILES = ['opdracht.typ', 'main.typ', 'lib.typ'] as const;
export type EditorFile = (typeof EDITOR_FILES)[number];

export function isEditorFile(v: unknown): v is EditorFile {
  return typeof v === 'string' && (EDITOR_FILES as readonly string[]).includes(v);
}

/** What the header shows and where the divider starts (`maatwerk-editor-info`). */
export interface EditorInfo {
  /** "Opdracht · Natuurkunde · gymnasium 4, 5, 6" */
  subtitle: string;
  /** The editor's share of the width (F-16), saved per user. */
  split: number;
  /** The AI panel's width in px (380 or more), saved per user. */
  aiWidth: number;
  /** The embedded emoji font (`utils/emoji-font.ts`); the frame has no bridge to ask. */
  emojiFontUrl: string;
}

/** A request from the iframe; every one is answered with `maatwerk-response` and its `id`. */
export type EditorRequest =
  | { type: 'maatwerk-read-text-versioned'; file: EditorFile }
  | { type: 'maatwerk-write-text'; file: EditorFile; content: string; expectedHash?: string }
  | { type: 'maatwerk-save-copy'; content: string }
  | { type: 'maatwerk-list-images' }
  | { type: 'maatwerk-save-image'; name: string; ext: string; base64: string; overwrite?: boolean }
  | { type: 'maatwerk-pick-image' }
  | { type: 'maatwerk-import-image'; token: string; name: string; overwrite?: boolean }
  | { type: 'maatwerk-clipboard-image' }
  | { type: 'maatwerk-editor'; method: string; args: unknown[] }
  | { type: 'maatwerk-confirm'; message: string; okLabel?: string; danger?: boolean }
  | { type: 'maatwerk-get-data-dir' }
  | { type: 'maatwerk-user-avatar' }
  | { type: 'maatwerk-editor-info' }
  | { type: 'maatwerk-set-split'; split: number }
  | { type: 'maatwerk-set-ai-width'; width: number }
  | { type: 'maatwerk-berichten'; method: BerichtenMethod; args: unknown[] }
  | AiRequestMessage;

/**
 * Berichten in the editor (step 48, design 3.3): always the open opdracht's thread (the main
 * window adds it; the iframe cannot name another). The main window tells the iframe about a
 * change with `{ type: 'maatwerk-berichten-changed' }`, and about a change of any thread (the
 * header button's count, `unreadAll`) with `{ type: 'maatwerk-berichten-any' }`.
 */
export type BerichtenMethod =
  'context' | 'unread' | 'unreadAll' | 'thread' | 'post' | 'edit' | 'delete' | 'markRead';

/**
 * A notice from the iframe (no answer). `editor-berichten`: the header's message button (step
 * 48b): close (after saving) and open the main window's message menu. `editor-user-menu`: the
 * avatar (step 53b, 086): the user menu opens over the editor. `editor-flushed`: the answer to
 * [`FLUSH_REQUEST`]; `ok` is false when a file is still not saved.
 */
export type EditorNotice =
  | { type: 'editor-close' }
  | { type: 'editor-user-menu' }
  | { type: 'editor-berichten' }
  | { type: 'editor-flushed'; ok: boolean };

/**
 * The main window asks the editor to save every file now, without asking or closing (the
 * window close and the logout, review 1.0 M8); it answers with `editor-flushed`.
 */
export const FLUSH_REQUEST = 'maatwerk-flush-request';

export type EditorMessage = (EditorRequest & { id: number }) | EditorNotice;

/** The answer to a request. */
export interface EditorResponse {
  type: 'maatwerk-response';
  id: number;
  result?: unknown;
  error?: string;
  /** The backend error's code (`conflict`, ...) when the call failed with one. */
  code?: string;
}

/** A colleague as the iframe needs it: names, afkorting, colour; no PIN or other fields. */
export interface EditorBerichtenUser {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
  afkorting?: string | null;
  kleur?: string | null;
  isAdmin?: boolean;
  actief?: boolean;
}

export interface EditorBerichtenContext {
  me: string;
  title: string;
  audience: string;
  users: EditorBerichtenUser[];
  colleagues: Suggestion[];
  observaties: Suggestion[];
  /** The role line per user ("sectievoorzitter", "getagd" when not linked). */
  roles: Record<string, string>;
  /** Observatie ids still linked to the opdracht (a tag to another one is struck through). */
  obsIds: string[];
}
