// SPDX-License-Identifier: AGPL-3.0-or-later
// Friction scan of Claude Code transcripts (decision 262, docs/process/milestone-closeout.md):
// tallies failed tool calls by tool and by a normalised first error line, and counts silent
// problems (mojibake, BOM, PowerShell `2>&1` false failures, long heredocs). Read-only.
//
//   node tools/friction-scan.mjs [transcript-dir] [--since 2026-12-31] [--json out.json] [--top N]
//
// `--since` counts only what happened from that day on (UTC), for instance one milestone.
// The default folder is this repository's project folder under ~/.claude/projects. The output
// holds commands and error lines: check it for student data before quoting it anywhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const jsonOut = opt('--json', '');
const topN = Number(opt('--top', '25'));
const sinceArg = opt('--since', '');
const since = sinceArg ? Date.parse(sinceArg) : 0;
if (Number.isNaN(since)) {
  console.error(`--since is not a date: ${sinceArg}`);
  process.exit(1);
}
const repoKey = process
  .cwd()
  .replace(/[:\\/]/g, '-')
  .replace(/\s/g, '-');
const dir = args[0] ?? path.join(os.homedir(), '.claude', 'projects', repoKey);

function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return walk(p);
    return e.name.endsWith('.jsonl') ? [p] : [];
  });
}

const textOf = (c) =>
  typeof c === 'string'
    ? c
    : Array.isArray(c)
      ? c.map((x) => (typeof x === 'string' ? x : (x.text ?? ''))).join('\n')
      : '';

function normalise(msg) {
  return msg
    .replace(/<\/?tool_use_error>/g, '')
    .replace(/[A-Za-z]:[\\/][^\s'"`)]*/g, '<path>')
    .replace(/(?:\/[\w.@-]+){2,}\/?/g, '<path>')
    .replace(/0x[0-9a-f]+/gi, '<hex>')
    .replace(/\d+(\.\d+)?/g, '<n>')
    .replace(/'[^']{0,80}'/g, "'…'")
    .replace(/"[^"]{0,80}"/g, '"…"')
    .replace(/`[^`]{0,80}`/g, '`…`')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

const ERROR_LINE =
  /error|denied|not found|cannot|could not|unexpected|unrecognized|refused|failed|fatal|No such|is not recognized|ParserError/i;

// The first line of a shell result that looks like an error, else the first non-empty line.
function shellErrorLine(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const exit = lines.find((l) => /^Exit code \d+/.test(l)) ?? '';
  const rest = lines.filter((l) => !/^Exit code/.test(l));
  return { exit, line: rest.find((l) => ERROR_LINE.test(l)) ?? rest[0] ?? '' };
}

function editTraits(s) {
  if (typeof s !== 'string') return [];
  const checks = [
    ['backslash', s.includes('\\')],
    ['dollar', s.includes('$')],
    ['backtick', s.includes('`')],
    ['CR', s.includes('\r')],
    ['tab', s.includes('\t')],
    ['non-ascii', /[^\x00-\x7f]/.test(s)],
  ];
  return checks.filter(([, hit]) => hit).map(([name]) => name);
}

const MOJIBAKE =
  /\u00C3[\x80-\xbf\u00A9\u00AB\u00BB\u00A8]|\u00E2\u20AC[\x80-\xbf\u2122\u0153"'\u201C\u201D]|\u00C2 /;
const CORRECTIONS = {
  again: /\bagain\b/i,
  'I told you': /\bI (?:already )?told you\b/i,
  'you forgot': /\byou forgot\b/i,
  'still not/wrong': /\bstill (?:not|wrong|broken|fails?)\b/i,
};

const bump = (obj, k) => (obj[k] = (obj[k] ?? 0) + 1);
const s = {
  files: 0,
  toolUses: 0,
  errors: 0,
  byTool: {},
  patterns: new Map(),
  edit: { notFound: 0, notUnique: 0, noChange: 0, traits: {} },
  silent: {
    psFalseFailures: 0,
    psErrorsWithRedirect: 0,
    longHeredocEOF: 0,
    mojibakeInResults: 0,
    mojibakeInWrites: 0,
    bomInResults: 0,
    bashCargoCalls: 0,
  },
  userMessages: 0,
  corrections: {},
};

for (const f of walk(dir)) {
  // A file that was last written before that day has nothing newer in it.
  if (since && fs.statSync(f).mtimeMs < since) continue;
  s.files++;
  const uses = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(f), crlfDelay: Infinity });
  for await (const raw of rl) {
    let e;
    try {
      e = JSON.parse(raw);
    } catch {
      continue;
    }
    if (since && !(Date.parse(e.timestamp) >= since)) continue;
    const content = e.message?.content;
    if (e.type === 'user' && typeof content === 'string' && !e.isMeta) {
      s.userMessages++;
      for (const [k, re] of Object.entries(CORRECTIONS))
        if (re.test(content)) bump(s.corrections, k);
    }
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      if (c.type === 'tool_use') {
        s.toolUses++;
        uses.set(c.id, c);
        bump(s.byTool, `${c.name} uses`);
        const cmd = String(c.input?.command ?? '');
        if (c.name === 'Bash' && /(^|[;&|]\s*)cargo\b/.test(cmd)) s.silent.bashCargoCalls++;
        if ((c.name === 'Write' || c.name === 'Edit') && MOJIBAKE.test(JSON.stringify(c.input)))
          s.silent.mojibakeInWrites++;
        continue;
      }
      if (c.type !== 'tool_result') continue;
      const text = textOf(c.content);
      if (MOJIBAKE.test(text)) s.silent.mojibakeInResults++;
      if (text.includes('﻿')) s.silent.bomInResults++;
      if (!c.is_error) continue;

      const u = uses.get(c.tool_use_id) ?? { name: '?', input: {} };
      const cmd = String(u.input?.command ?? '');
      s.errors++;
      bump(s.byTool, `${u.name} errors`);
      let key;
      let example = text.split(/\r?\n/)[0];
      if (/doesn't want to proceed|was rejected|denied by|auto mode classifier/i.test(text)) {
        key = `${u.name} | <denied or no verdict>`;
      } else if (u.name === 'Bash' || u.name === 'PowerShell') {
        const { exit, line } = shellErrorLine(text);
        key = `${u.name} | ${normalise(line)}`;
        example = `${exit} ${line}`;
        if (u.name === 'PowerShell' && /2>&1/.test(cmd)) {
          s.silent.psErrorsWithRedirect++;
          const looksOk = !/FAILED|failed|error(\[|:)/.test(
            text.replace(/NativeCommandError/g, ''),
          );
          if (/Exit code 255/.test(text) || (/NativeCommandError/.test(text) && looksOk))
            s.silent.psFalseFailures++;
        }
        if (/unexpected EOF while looking/.test(text) && cmd.split('\n').length > 50)
          s.silent.longHeredocEOF++;
      } else {
        key = `${u.name} | ${normalise(example)}`;
      }
      if (u.name === 'Edit') {
        if (/No changes to make/.test(text)) s.edit.noChange++;
        const notFound = /String to replace not found/i.test(text);
        const notUnique = /Found \d+ matches/i.test(text);
        if (notFound) s.edit.notFound++;
        if (notUnique) s.edit.notUnique++;
        if (notFound || notUnique) {
          const traits = editTraits(u.input?.old_string);
          for (const t of traits.length ? traits : ['(none)']) bump(s.edit.traits, t);
        }
      }
      const p = s.patterns.get(key) ?? { count: 0, sessions: new Set(), example };
      p.count++;
      p.sessions.add(path.basename(f));
      s.patterns.set(key, p);
    }
  }
}

const top = [...s.patterns]
  .map(([key, p]) => ({
    key,
    count: p.count,
    sessions: p.sessions.size,
    example: p.example.slice(0, 160),
  }))
  .sort((a, b) => b.count - a.count);

console.log(`${dir}\n${s.files} files, ${s.toolUses} tool calls, ${s.errors} errors\n`);
console.log('By tool:', JSON.stringify(s.byTool));
console.log('Edit failures:', JSON.stringify(s.edit));
console.log('Silent problems:', JSON.stringify(s.silent));
console.log(`User messages: ${s.userMessages}, corrections:`, JSON.stringify(s.corrections));
console.log(`\nTop ${topN} error patterns (count, sessions, pattern, example):`);
for (const t of top.slice(0, topN))
  console.log(`${t.count}\t${t.sessions}\t${t.key}\n\t\t${t.example}`);
if (jsonOut) {
  const { patterns: _patterns, ...rest } = s;
  fs.writeFileSync(jsonOut, JSON.stringify({ ...rest, top }, null, 1));
}
