// SPDX-License-Identifier: AGPL-3.0-or-later

// Typst syntax colouring for CodeMirror (split from editor-init.js in step 44b), and
// `inMathAt`, which reads the text with the same tokenizer: the toolbar's "is the cursor in
// $…$" follows the colouring exactly (user 2026-12-01; it used to count every $).

import { HighlightStyle, StreamLanguage, StringStream } from '@codemirror/language';
import { Tag, tags } from '@lezer/highlight';

// Lezer has no underline tag, so the stream tokens map to a custom one.
const underlineTag = Tag.define();

/** Token styling lives in editor-cm.css as .cm-<token> classes. */
export const typstHighlightStyle = HighlightStyle.define([
  { tag: tags.comment, class: 'cm-comment' },
  { tag: tags.keyword, class: 'cm-keyword' },
  { tag: tags.string, class: 'cm-string' },
  { tag: tags.number, class: 'cm-number' },
  { tag: tags.heading, class: 'cm-heading' },
  { tag: tags.strong, class: 'cm-strong' },
  { tag: tags.emphasis, class: 'cm-em' },
  { tag: tags.meta, class: 'cm-meta' },
  { tag: underlineTag, class: 'cm-underline' },
]);

export interface TypstState {
  inBlockComment: boolean;
  inMath: boolean;
  awaitUnderlineBracket: boolean;
  underlineDepth: number;
}

const startState = (): TypstState => ({
  inBlockComment: false,
  inMath: false,
  awaitUnderlineBracket: false,
  underlineDepth: 0,
});

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const STRONG = /^\*(?:[^*]|(?<=[\p{L}\p{N}])\*(?=[\p{L}\p{N}]))+\*(?![\p{L}\p{N}])/u;
const EMPHASIS = /^_(?:[^_]|(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}]))+_(?![\p{L}\p{N}])/u;

/** One token: its style name, or null for plain text. */
function token(stream: StringStream, state: TypstState): string | null {
  // Underline: waiting for [ after #underline
  if (state.awaitUnderlineBracket) {
    if (stream.eatSpace()) return null;
    state.awaitUnderlineBracket = false;
    if (stream.peek() === '[') {
      stream.next();
      state.underlineDepth = 1;
      return 'underline';
    }
  }

  // Underline: inside #underline[…]
  if (state.underlineDepth > 0) {
    const ch = stream.peek();
    if (ch === '[' || ch === ']') {
      stream.next();
      state.underlineDepth += ch === '[' ? 1 : -1;
      return 'underline';
    }
    while (!stream.eol() && stream.peek() !== '[' && stream.peek() !== ']') stream.next();
    return 'underline';
  }

  if (state.inBlockComment) {
    if (stream.match('*/')) state.inBlockComment = false;
    else stream.next();
    return 'comment';
  }
  if (stream.match('//')) {
    stream.skipToEnd();
    return 'comment';
  }
  if (stream.match('/*')) {
    state.inBlockComment = true;
    return 'comment';
  }

  // An escaped character (\$, \#, \*): text, never markup.
  if (stream.peek() === '\\') {
    stream.next();
    stream.next();
    return state.inMath ? 'meta' : null;
  }

  // Math mode $…$
  if (stream.peek() === '$') {
    stream.next();
    state.inMath = !state.inMath;
    return 'meta';
  }
  if (state.inMath) {
    stream.next();
    return 'meta';
  }

  // Raw text `…`
  if (stream.peek() === '`') {
    stream.next();
    while (!stream.eol() && stream.peek() !== '`') stream.next();
    if (!stream.eol()) stream.next();
    return 'string';
  }

  // String literals
  if (stream.peek() === '"') {
    stream.next();
    while (!stream.eol() && stream.peek() !== '"') {
      if (stream.peek() === '\\') stream.next();
      stream.next();
    }
    if (!stream.eol()) stream.next();
    return 'string';
  }

  // Headings at the start of a line: = / == / ===
  if (stream.sol() && stream.match(/^={1,3}\s/)) {
    stream.skipToEnd();
    return 'heading';
  }

  // Typst keywords/functions: #identifier
  if (stream.peek() === '#') {
    stream.next();
    if (stream.match(/^underline(?![a-zA-Z0-9_])/)) {
      state.awaitUnderlineBracket = true;
      return 'keyword';
    }
    return stream.match(/^[a-zA-Z_][a-zA-Z0-9_]*/) ? 'keyword' : null;
  }

  // Bold *…* / emphasis _…_: like Typst, the markers only count at word boundaries
  // (render_uitleg is no emphasis), and only with a closing marker on the same line.
  if (!LETTER_OR_DIGIT.test(stream.string.charAt(stream.pos - 1))) {
    if (stream.match(STRONG)) return 'strong';
    if (stream.match(EMPHASIS)) return 'emphasis';
  }

  if (stream.match(/^\d+(\.\d+)?(pt|em|cm|mm|in|%)?/)) return 'number';

  stream.next();
  return null;
}

export const typstLanguage = StreamLanguage.define<TypstState>({
  name: 'typst',
  tokenTable: { underline: underlineTag },
  languageData: { commentTokens: { line: '//' } },
  startState,
  copyState: (s) => ({ ...s }),
  token,
});

/**
 * True when offset `pos` of `text` is inside $…$, as the colouring reads it: an escaped \$,
 * a $ in a comment, string or raw text does not count.
 */
export function inMathAt(text: string, pos: number): boolean {
  const state = startState();
  let lineStart = 0;
  for (const line of text.split('\n')) {
    const stream = new StringStream(line, 4, 2);
    while (!stream.eol()) {
      if (lineStart + stream.pos >= pos) return state.inMath;
      stream.start = stream.pos;
      token(stream, state);
    }
    if (lineStart + line.length >= pos) return state.inMath;
    lineStart += line.length + 1;
  }
  return state.inMath;
}
