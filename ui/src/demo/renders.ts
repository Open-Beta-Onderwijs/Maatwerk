// SPDX-License-Identifier: AGPL-3.0-or-later

// Pre-rendered Typst output for the demo (M1.1h, decisions 41-42): `npm run demo:renders`
// renders the demo fixture's opdrachten, its rubric, a sample rapport per kind of toets and for a PO, and
// one sample batch of Opdrachten genereren with the real renderer into ./renders/. The demo shows them instead of
// the mock's placeholder pages. They do not follow edits: an edited opdracht shows its stored
// pages, and a new opdracht falls back to the mock's placeholder.

import type { BatchJob, BatchOptions } from '../bridge/api';
import type { EditorUpdateEvent } from '../bridge/bindings';
import type { MockApi } from '../bridge/mock/mock-api';

/** SVG pages, loaded when first shown: `<name>-<page>.svg`, pages from 1. */
const SVGS = import.meta.glob<string>('./renders/*.svg', { query: '?raw', import: 'default' });
/** PDFs as asset URLs: `<name>.pdf`. */
const PDFS = import.meta.glob<string>('./renders/*.pdf', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** The rubric's pages and PDF. */
const RUBRIC = 'rubric';
/** The sample rapporten: for every ordinary toets, and for every PO. */
const RAPPORT = 'rapport';
const RAPPORT_PO = 'rapport-po';
/** The sample batch of Opdrachten genereren, shown for every batch of more than one job. */
const BATCH = 'opdrachten-genereren';
const opdracht = (id: string) => `opdracht-${id}`;

/** The stored page names of `name`, in page order. */
export function pageKeys(keys: readonly string[], name: string): string[] {
  const prefix = `./renders/${name}-`;
  return keys
    .filter((k) => k.startsWith(prefix) && /^\d+\.svg$/.test(k.slice(prefix.length)))
    .sort((a, b) => parseInt(a.slice(prefix.length), 10) - parseInt(b.slice(prefix.length), 10));
}

const loaded = new Map<string, Promise<string[]>>();

/** The SVG pages of `name`; empty when there is no pre-render. */
function pages(name: string): Promise<string[]> {
  let p = loaded.get(name);
  if (!p) {
    p = Promise.all(pageKeys(Object.keys(SVGS), name).map((k) => SVGS[k]!()));
    loaded.set(name, p);
  }
  return p;
}

/** The bytes of PDF `name`; null when there is no pre-render or it cannot be fetched. */
async function pdf(name: string): Promise<Uint8Array | null> {
  const url = PDFS[`./renders/${name}.pdf`];
  if (!url) return null;
  try {
    const res = await fetch(url);
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The pre-render for a batch: an opdracht's own PDF for one job, else the sample. */
export function batchName(jobs: readonly Pick<BatchJob, 'opdrachtId'>[]): string {
  return jobs.length === 1 ? opdracht(jobs[0]!.opdrachtId) : BATCH;
}

/**
 * The sample rapport for a toets, by what its rapport says (domain/rapport.ts): two marks, OBIT or a
 * Cesuur have their own; a kind without a toets in the demo (Bloom, Goed per punt) shows the ordinary one.
 */
export function rapportName(info: Record<string, unknown>): string {
  if (info.norms) return `${RAPPORT}-twee-cijfers`;
  if (info.taxonomie === 'OBIT') return `${RAPPORT}-obit`;
  if ((info.norm as { methode?: string } | undefined)?.methode === 'cesuur')
    return `${RAPPORT}-cesuur`;
  return RAPPORT;
}

/**
 * Swaps the mock's placeholder renders for the pre-renders. The mock's own method runs first, so
 * its checks (rights, ids, progress) stay; only the pages or the PDF bytes change.
 */
export function installRenders(mock: MockApi): void {
  const m = mock;
  const replace = async (pdfPath: string, name: string) => {
    const bytes = await pdf(name);
    if (bytes) m.replacePdf(pdfPath, bytes);
  };

  const assignmentSvg = m.renderAssignmentSvg.bind(m);
  m.renderAssignmentSvg = async (id, title, previewContent) => {
    const r = await assignmentSvg(id, title, previewContent);
    const stored = await pages(opdracht(id));
    return stored.length ? { ...r, pages: stored } : r;
  };

  const batch = m.renderAssignmentBatch.bind(m);
  m.renderAssignmentBatch = async (jobs: BatchJob[], opts?: BatchOptions) => {
    const r = await batch(jobs, opts);
    await replace(r.pdfPath, batchName(jobs));
    return r;
  };

  const rubricSvg = m.renderRubricSvg.bind(m);
  m.renderRubricSvg = async (info) => {
    const r = await rubricSvg(info);
    const stored = await pages(RUBRIC);
    return stored.length ? { ...r, pages: stored } : r;
  };

  const rubricPdf = m.renderRubricPdf.bind(m);
  m.renderRubricPdf = async (info) => {
    const r = await rubricPdf(info);
    await replace(r.pdfPath, RUBRIC);
    return r;
  };

  const rapportPdf = m.renderRapportPdf.bind(m);
  m.renderRapportPdf = async (examId, students, info) => {
    const r = await rapportPdf(examId, students, info);
    await replace(r.pdfPath, rapportName(info));
    return r;
  };

  const poRapportPdf = m.renderPoRapportPdf.bind(m);
  m.renderPoRapportPdf = async (examId, students, info) => {
    const r = await poRapportPdf(examId, students, info);
    await replace(r.pdfPath, RAPPORT_PO);
    return r;
  };

  // The editor: the first good compile of a session shows the opdracht's stored pages.
  const sessions = new Map<number, string[]>();
  const shown = new Set<number>();
  const editorOpen = m.editorOpen.bind(m);
  m.editorOpen = async (id, title) => {
    const opened = await editorOpen(id, title);
    const stored = await pages(opdracht(id));
    if (stored.length) sessions.set(opened.session, stored);
    return opened;
  };
  m.editor.rewrite = (u: EditorUpdateEvent): EditorUpdateEvent => {
    const stored = sessions.get(u.session);
    if (!u.ok || !stored) return u;
    const first = !shown.has(u.session);
    shown.add(u.session);
    return {
      ...u,
      pageCount: stored.length,
      pages: first
        ? stored.map((svg, index) => ({ index, hash: `demo-${u.session}-${index}`, svg }))
        : [],
    };
  };
}
