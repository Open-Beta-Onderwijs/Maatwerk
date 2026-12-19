// SPDX-License-Identifier: AGPL-3.0-or-later

// Real Typst renders for the mock build (step 53b; shared since M1.1c): `maatwerk-cli
// render-serve` on a copy of a synthetic fixture renders what the app's render commands render,
// and `realRenders` swaps the mock's canned PDFs and previews for them. Used by the screen
// catalogue and the README screenshots; needs `cargo build --release -p maatwerk-cli`.

import { spawn, execFileSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { withMock } from './helpers';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI = join(
  ROOT,
  'target',
  'release',
  process.platform === 'win32' ? 'maatwerk-cli.exe' : 'maatwerk-cli',
);

/** The fixture the renderer copies: the one the mock build was made from. */
let fixture = 'school';

/** Sets the renderer's fixture; before the first render. */
export function setRenderFixture(name: string): void {
  fixture = name;
}

let renderer: ChildProcessWithoutNullStreams | null = null;
/** The renderer's copy of the fixture; opdrachten the mock made or changed are written into it. */
let dataDir = '';
/** The renderer's output folder (its PDFs). */
let outDir = '';
let renderSeq = 0;
const pending = new Map<number, (line: string) => void>();

function startRenderer(): ChildProcessWithoutNullStreams {
  if (renderer) return renderer;
  if (!existsSync(CLI)) throw new Error(`no ${CLI}: run cargo build --release -p maatwerk-cli`);
  const data = mkdtempSync(join(tmpdir(), 'maatwerk-render-data-'));
  execFileSync(process.execPath, [join(ROOT, 'tools/fixtures/generate.mjs'), fixture, data]);
  dataDir = data;
  const out = mkdtempSync(join(tmpdir(), 'maatwerk-render-pdf-'));
  outDir = out;
  const child = spawn(CLI, ['render-serve', data, out]);
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      const id = (JSON.parse(line) as { id: number }).id;
      pending.get(id)?.(line);
      pending.delete(id);
    }
  });
  child.stderr.on('data', (d) => process.stderr.write(d));
  renderer = child;
  return child;
}

/** One render request (JSON text from the page); a PDF comes back as base64. */
function render(json: string): Promise<string> {
  const child = startRenderer();
  const id = ++renderSeq;
  const { files, ...rest } = JSON.parse(json) as { files?: Record<string, string> };
  // The opdracht folders as the mock has them now (copies, new versions, AI edits).
  for (const [rel, b64] of Object.entries(files ?? {})) {
    if (rel.split('/').includes('..')) continue;
    const path = join(dataDir, ...rel.split('/'));
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, Buffer.from(b64, 'base64'));
  }
  const req = { ...rest, id };
  return new Promise((resolve) => {
    pending.set(id, (line) => {
      const answer = JSON.parse(line) as { pdf?: string; pdf64?: string };
      if (answer.pdf) answer.pdf64 = readFileSync(answer.pdf).toString('base64');
      resolve(JSON.stringify(answer));
    });
    child.stdin.write(`${JSON.stringify(req)}\n`);
  });
}

/** Ends the renderer and removes its temp folders (in a spec's `test.afterAll`). */
export function stopRenderer(): void {
  const child = renderer;
  renderer = null;
  if (!child) return;
  const dirs = [dataDir, outDir].filter(Boolean);
  dataDir = '';
  outDir = '';
  // After it exits: on Windows a running process keeps its files open.
  child.once('exit', () => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });
  child.stdin.end();
}

/** Lets the page reach the renderer; call before the first `page.goto`. */
export async function bootRenders(page: Page): Promise<void> {
  await page.exposeFunction('__catalogueRender', render).catch(() => {});
}

/** Replaces the mock's canned renders with real ones (after every page load). */
export async function realRenders(page: Page): Promise<void> {
  await withMock(page, (m) => {
    type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const mm = m as unknown as Any;
    const w = window as unknown as { __catalogueRender: (j: string) => Promise<string> };
    /** The mock's files of these opdrachten, base64, for the renderer's data folder. */
    const filesOf = (ids: string[]): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const [path, bytes] of mm.files as Map<string, Uint8Array>) {
        if (!ids.some((id) => path.startsWith(`opdrachten/${id}/`))) continue;
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000)
          bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        out[path] = btoa(bin);
      }
      return out;
    };
    const call = async (req: Any): Promise<Any> => {
      const ids = [
        req.opdrachtId,
        ...((req.jobs as Any[] | undefined) ?? []).map((j) => j.opdrachtId),
      ];
      const withFiles = { ...req, files: filesOf(ids.filter((x): x is string => !!x)) };
      const r = JSON.parse(await w.__catalogueRender(JSON.stringify(withFiles))) as Any;
      if (r.error) throw Object.assign(new Error(r.error), { kind: 'typst', message: r.error });
      return r;
    };
    const pdf = (name: string, r: Any): string => {
      const bin = atob(r.pdf64 as string);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const path = `C:\\Maatwerk-mock\\temp\\${name}`;
      mm.pdfs.set(path, bytes);
      const old = mm.pdfUrls.get(path);
      if (old) URL.revokeObjectURL(old);
      mm.pdfUrls.delete(path);
      return path;
    };
    mm.renderRapportPdf = async (_id: string, students: unknown, info: unknown) => {
      const r = await call({ kind: 'rapport', students, info });
      return { pdfPath: pdf('rapport_preview.pdf', r), warnings: r.warnings };
    };
    mm.renderPoRapportPdf = async (_id: string, students: unknown, info: unknown) => {
      const r = await call({ kind: 'po-rapport', students, info });
      return { pdfPath: pdf('rapport_preview.pdf', r), warnings: r.warnings };
    };
    mm.renderRubricPdf = async (info: unknown) => {
      const r = await call({ kind: 'rubric-pdf', info });
      return { pdfPath: pdf('rubric_preview.pdf', r), warnings: r.warnings };
    };
    mm.renderRubricSvg = async (info: unknown) => {
      const r = await call({ kind: 'rubric-svg', info });
      return { pages: r.pages, warnings: r.warnings };
    };
    mm.renderAssignmentSvg = async (opdrachtId: string, title: string, previewContent?: string) => {
      const r = await call({ kind: 'assignment-svg', opdrachtId, title, previewContent });
      return { pages: r.pages, warnings: r.warnings };
    };
    mm.renderAssignmentBatch = async (jobs: unknown[], opts: Any = {}) => {
      const total = jobs.length;
      for (const cb of mm.progressListeners) cb({ done: 0, total });
      const r = await call({ kind: 'batch', jobs, opts });
      for (const cb of mm.progressListeners) cb({ done: total, total });
      return {
        pdfPath: pdf(opts.outputName ?? 'opdrachten.pdf', r),
        pages: r.pages,
        warnings: r.warnings,
      };
    };
    // The live editor: every successful compile shows the real pages of the buffer (and not
    // the demo's stored pages, ui/src/demo/renders.ts).
    const ed = mm.editor as Any;
    ed.rewrite = null;
    const emit = ed.emit.bind(ed) as (u: Any) => void;
    let opened = { id: '', title: '' };
    const open = mm.editorOpen.bind(mm) as (id: string, t: string) => Promise<unknown>;
    mm.editorOpen = (id: string, title: string) => {
      opened = { id, title };
      return open(id, title);
    };
    ed.emit = (u: Any) => {
      const s = ed.sessions.get(u.session);
      if (!u.ok || !s) return emit(u);
      call({
        kind: 'assignment-svg',
        opdrachtId: opened.id,
        title: opened.title,
        previewContent: ed.text(s),
      })
        .then((r) =>
          emit({
            ...u,
            pageCount: r.pages.length,
            pages: (r.pages as string[]).map((svg, index) => ({
              index,
              hash: `real-${u.generation}-${index}`,
              svg,
            })),
          }),
        )
        .catch(() => emit(u));
    };
  });
}
