// SPDX-License-Identifier: AGPL-3.0-or-later

// The graph of the levels (design spec 3.10, PLAN-2 decision 32): one point per test in test order (PO's
// are left out by the caller, with a note), the test badges on the x-axis, a y-axis 0-100 %, dashed
// lines, a dot per value with its percentage always shown right of it. One graph has the levels of one
// taxonomie, all of them (M6 decisions 53 and 62); with OBIT and Bloom the letter stands before the
// percentage. Per test the labels are sorted and pushed apart to at least 14 px; the stack moves up if it would cross the axis.
// A line stops at every percentage in its way and goes on behind it (M5 decision 200).
// The current test gets an accent-tint band (the exam overview).

import type { TaxonomieMetNiveaus } from '../domain/grades';
import { NIVEAU_HEX, niveauStijlen, type NiveauStijl } from '../domain/niveau-stijl';
import type { Exam } from '../domain/types';
import { esc } from '../utils/html';
import { examBadgeHtml } from './common';
import { examNumber } from '../domain/exam-info';

export interface RttiLinePoint {
  exam: Exam;
  /** Per level from low to high in percent; null where the test has no such points. */
  pcts: (number | null)[];
}

/** Least distance between two labels of one test, in px. */
export const LABEL_GAP = 14;
const LABEL_H = 14;

/**
 * Label tops for values drawn at `ys` (dot centres): each label centred on its dot, then pushed
 * down to keep `gap` px between labels, and the whole stack moved up if it would end below
 * `bottom`. Returned in the order of `ys`.
 */
export function spreadLabels(ys: readonly number[], bottom: number, gap = LABEL_GAP): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const out = new Array<number>(ys.length);
  let prev = -Infinity;
  for (const { y, i } of order) {
    const top = Math.max(y - LABEL_H / 2, prev + gap);
    out[i] = top;
    prev = top;
  }
  const over = prev + gap - bottom;
  if (over > 0) for (let i = 0; i < out.length; i++) out[i]! -= over;
  return out;
}

/** The room a percentage takes: the text and a small margin, so that a line stays clear of it. */
export interface LabelBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** From a dot to its label: a stub of line between the two would look like a stray mark. */
const LABEL_DX = 9;

/** The letter of a level before its percentage, with the space: the widest is that of Bloom's O. */
const LETTER_W = 13;

/**
 * The box of the label of `value` at (`lx`, `ly`), from its dot on; the digits are tabular (about
 * 7 px, "%" 10). `before`: the room that the letter takes.
 */
const labelBox = (lx: number, ly: number, value: number, before: number): LabelBox => ({
  x0: lx - LABEL_DX,
  x1: lx + before + String(value).length * 7 + 12,
  y0: ly + 1,
  y1: ly + 13,
});

type Point = readonly [x: number, y: number];
type Piece = readonly [from: Point, to: Point];

/** A piece of line shorter than this is a speck between two labels: left out. */
const MIN_PIECE = 3;

/** What is left of the line from `a` to `b` outside the boxes. */
export function cutLine(a: Point, b: Point, boxes: readonly LabelBox[]): Piece[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const at = (t: number): Point => [a[0] + t * dx, a[1] + t * dy];
  // Per box the part of the line inside it, as fractions of its length.
  const inside = boxes
    .map((box) => {
      let from = 0;
      let to = 1;
      for (const [start, d, lo, hi] of [
        [a[0], dx, box.x0, box.x1],
        [a[1], dy, box.y0, box.y1],
      ] as const) {
        if (d === 0) {
          if (start <= lo || start >= hi) return null;
          continue;
        }
        const [t0, t1] = [(lo - start) / d, (hi - start) / d];
        from = Math.max(from, Math.min(t0, t1));
        to = Math.min(to, Math.max(t0, t1));
      }
      return from < to ? { from, to } : null;
    })
    .filter((part) => part !== null)
    .sort((p, q) => p.from - q.from);
  const out: Piece[] = [];
  const length = Math.hypot(dx, dy);
  let done = 0;
  for (const { from, to } of [...inside, { from: 1, to: 1 }]) {
    if ((from - done) * length >= MIN_PIECE) out.push([at(done), at(from)]);
    done = Math.max(done, to);
  }
  return out;
}

interface RttiLineDot {
  niveau: NiveauStijl;
  cx: number;
  cy: number;
  r: number;
  /** Label position (left, top) in px. */
  lx: number;
  ly: number;
  value: number;
  /** "75%", or "O 75%". */
  text: string;
  tip: string;
}

export interface RttiLineModel {
  W: number;
  H: number;
  x0: number;
  x1: number;
  yt: number;
  yb: number;
  grid: { y: number; label: string }[];
  /** Per level the pieces of its line, clear of the labels. */
  lines: { niveau: NiveauStijl; pieces: Piece[] }[];
  dots: RttiLineDot[];
  /** Badge centre per test, in percent of the width. */
  codes: { leftPct: number; exam: Exam }[];
  /** The band behind the current test, if it is in the chart. */
  highlight: { x: number; y: number; w: number; h: number } | null;
}

export function rttiLineModel(
  points: readonly RttiLinePoint[],
  W: number,
  H: number,
  currentId: string | null = null,
  taxonomie: TaxonomieMetNiveaus = 'rtti',
): RttiLineModel {
  const niveaus = niveauStijlen(taxonomie);
  const before = taxonomie === 'rtti' ? 0 : LETTER_W;
  const x0 = 52;
  const x1 = W - 28;
  const yt = 24;
  const yb = H - 36;
  // Room inside the axes (user 2026-11-15): the first and last test are not on the border; the
  // right side also holds the value labels.
  const p0 = x0 + 32;
  const p1 = x1 - 44 - before;
  const xr = (j: number) =>
    points.length === 1 ? (p0 + p1) / 2 : p0 + (j * (p1 - p0)) / (points.length - 1);
  const yr = (v: number) => yb - (v / 100) * (yb - yt);
  const dots: RttiLineDot[] = [];
  points.forEach((p, j) => {
    const vals = niveaus
      .map((niveau, i) => ({ niveau, v: p.pcts[i] }))
      .filter((x): x is { niveau: NiveauStijl; v: number } => x.v != null);
    const tops = spreadLabels(
      vals.map((x) => yr(x.v)),
      yb + 4,
    );
    const code = examNumber(p.exam);
    const current = p.exam.id === currentId;
    vals.forEach((x, k) => {
      dots.push({
        niveau: x.niveau,
        cx: xr(j),
        cy: yr(x.v),
        r: current ? 6 : 4.5,
        lx: Math.round(xr(j) + LABEL_DX),
        ly: Math.round(tops[k]!),
        value: x.v,
        text: before ? `${x.niveau.letter} ${x.v}%` : `${x.v}%`,
        tip: `${x.niveau.letter} ${code}: ${x.v}%`,
      });
    });
  });
  const boxes = dots.map((d) => labelBox(d.lx, d.ly, d.value, before));
  const lines = niveaus.map((niveau) => {
    const own = dots.filter((d) => d.niveau === niveau);
    const pieces = own.slice(1).flatMap((d, i) => {
      const prev = own[i]!;
      return cutLine([prev.cx, prev.cy], [d.cx, d.cy], boxes);
    });
    return { niveau, pieces };
  });
  const cur = points.findIndex((p) => p.exam.id === currentId);
  return {
    W,
    H,
    x0,
    x1,
    yt,
    yb,
    grid: [0, 25, 50, 75, 100].map((v) => ({ y: yr(v), label: `${v}%` })),
    lines,
    dots,
    codes: points.map((p, j) => ({ leftPct: (xr(j) / W) * 100, exam: p.exam })),
    highlight: cur < 0 ? null : { x: xr(cur) - 22, y: yt - 8, w: 44, h: yb - yt + 16 },
  };
}

/** The legend: the letter and the name of every level (spec 2.6). */
export function rttiLegendHtml(taxonomie: TaxonomieMetNiveaus = 'rtti'): string {
  const keys = niveauStijlen(taxonomie).map(
    ({ letter, naam, kleur }) =>
      `<span><span class="ov-rtti-key ov-rtti--${kleur}"></span>${letter} <span class="ov-rtti-legend__name">${naam}</span></span>`,
  );
  return `<div class="ov-rtti-legend">${keys.join('')}</div>`;
}

const f1 = (x: number) => x.toFixed(1);

/** The chart (SVG, labels as SVG text; the badges as HTML under it). */
export function rttiLineHtml(m: RttiLineModel, label: string): string {
  const hl = m.highlight
    ? `<rect class="ov-rline__hl" x="${f1(m.highlight.x)}" y="${f1(m.highlight.y)}" width="${m.highlight.w}" height="${f1(m.highlight.h)}" rx="8"></rect>`
    : '';
  const grid = m.grid
    .map(
      (g) =>
        `<line class="ov-rline__grid" x1="${m.x0}" x2="${m.x1}" y1="${f1(g.y)}" y2="${f1(g.y)}"></line>` +
        `<text class="ov-rline__ylabel" x="${m.x0 - 10}" y="${f1(g.y + 4)}" text-anchor="end">${g.label}</text>`,
    )
    .join('');
  const axis = `<line class="ov-rline__axis" x1="${m.x0}" x2="${m.x0}" y1="${m.yt}" y2="${m.yb}"></line>`;
  const lines = m.lines
    .filter((l) => l.pieces.length)
    .map(
      (l) =>
        `<path d="${l.pieces.map(([a, b]) => `M${f1(a[0])},${f1(a[1])}L${f1(b[0])},${f1(b[1])}`).join('')}" fill="none" stroke="${NIVEAU_HEX[l.niveau.kleur]}" stroke-width="2" stroke-dasharray="5 5" stroke-linecap="round" opacity="0.75"></path>`,
    )
    .join('');
  const dots = m.dots
    .map(
      (d) =>
        `<circle class="ov-rline__dot" cx="${f1(d.cx)}" cy="${f1(d.cy)}" r="${d.r}" fill="${NIVEAU_HEX[d.niveau.kleur]}"><title>${esc(d.tip)}</title></circle>` +
        `<text class="ov-rline__value ov-rline__value--${d.niveau.kleur}" x="${d.lx}" y="${d.ly + 11}">${d.text}</text>`,
    )
    .join('');
  const codes = m.codes
    .map(
      (c) =>
        `<span class="ov-rline__code" data-left="${c.leftPct.toFixed(2)}%">${examBadgeHtml(c.exam, c.exam.title ?? '')}</span>`,
    )
    .join('');
  return (
    `<div class="ov-rline">` +
    `<svg class="ov-rline__svg" viewBox="0 0 ${m.W} ${m.H}" role="img" aria-label="${esc(label)}">${hl}${grid}${axis}${lines}${dots}</svg>` +
    `<div class="ov-rline__codes">${codes}</div></div>`
  );
}
