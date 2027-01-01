// SPDX-License-Identifier: AGPL-3.0-or-later

// One group's score grid in the score modal: scores, observaties and overwritten grades,
// typed, pasted or cut; undo; colleagues' changes and cursors; the numpad keys
// (docs/specs/score-grid.md).

import { examQuestionLabels } from '../../domain/question-structure';
import { formatNumber } from '../../domain/format';
import { esc } from '../../utils/html';
import { closePersistent, persistentError, toast } from '../../shell/toast';
import {
  createScoreGrid,
  type CellChange,
  type CellValue,
  type ScoreGrid,
} from '../../components/score-grid/score-grid';
import {
  computeRowStatus,
  failsText,
  gradeInfoOf,
  groupStatus,
  hasMark,
  isInvalidScore,
  markColumns,
  normalizeScore,
  parseGradeInput,
  recomputeRow,
  recomputeSummaryRow,
  scoreCellText,
  type GridData,
} from '../../domain/scoregrid';
import {
  markOf,
  sameMarkOf,
  sameOverride,
  withMark,
  type MarkOverride,
} from '../../domain/overrides';
import type { Exam, Niveau, Observatie, Override, ScoreRecord, Student } from '../../domain/types';
import * as Presence from '../../presence';
import { Store } from '../../store';
import { showCellMenu, type CellMenuItem } from './cell-menu';
import { gridColumns, gridLayout, isGradeCol, isObsCol, isQCol, type RowStatus } from './cells';
import { gridKeyHandler } from './grid-keys';
import {
  REMOTE_FLASH_MS,
  asOneStep,
  cellKey,
  changedInBackground,
  clearUnsaved,
  isUnsaved,
  pendingSaves,
  pushHistory,
  saveCell,
  session,
  type CellId,
  type GroupGridSync,
  type RemoteCursor,
} from './session';

export function createGroupGrid(
  container: HTMLElement,
  exam: Exam,
  students: Student[],
  gridData: GridData,
  year: string,
  obsArr: Observatie[] = [],
  /** Step 35: students whose scores this session may not change (read-only rows). */
  isLocked: (studentId: string) => boolean = () => false,
): ScoreGrid {
  const layout = gridLayout(exam, obsArr.length, gridData);
  const { O, firstQCol, lastQCol, obsStart, gradeCol, summaryIdx, stdIdx } = layout;
  const firstDataRow = 0;
  const lastDataRow = layout.lastDataRow;
  const overrides = (gridData.overrides ??= {});
  gridData.gradeInfo ??= {};
  /** The two levels of a toets with two marks. */
  const niveaus = Object.keys(exam.norm?.apart ?? {}) as Niveau[];
  /** The level of a Cijfer column; null for the only mark. */
  const niveauOf = (col: number) => markColumns(gridData)[col - gradeCol] ?? null;
  const infoOf = (row: number, col: number) => gradeInfoOf(gridData, row, col - gradeCol);
  const cellId = (col: number): CellId =>
    isGradeCol(layout, col) ? `cijfer${niveauOf(col) ?? ''}` : col;

  const editableCols = [
    ...Array.from({ length: layout.N }, (_, i) => firstQCol + i),
    ...Array.from({ length: O }, (_, i) => obsStart + i),
  ];
  const locked = (row: number) =>
    row <= lastDataRow && !!students[row] && isLocked(String(students[row].id));
  const qCol = (col: number) => isQCol(layout, col);
  const obsCol = (col: number) => isObsCol(layout, col);

  // The first empty question column of a row, or null when all are filled.
  function firstEmptyQ(row: number): number | null {
    for (let c = firstQCol; c <= lastQCol; c++) {
      const v = gridData[row]![c];
      if (v === '' || v === undefined || v === null) return c;
    }
    return null;
  }
  function goTo(row: number, col: number | undefined): void {
    if (row < firstDataRow || row > lastDataRow || col === undefined || col < 0) return;
    grid.selectCell(row, col);
  }

  let selectedCell = { row: -1, col: -1 };

  // ── Saving & background changes ───────────────────────────────────────────
  const save = (row: number, col: number, write: () => Promise<unknown>) =>
    saveCell(students[row], cellId(col), write);
  const unsaved = (row: number, col: number) => isUnsaved(students[row], cellId(col));
  const saving = (row: number, col: number) =>
    pendingSaves.has(cellKey(students[row], cellId(col)));
  // Saves are queued and may run after a switch of subject: pin this one.
  const subject = Store.getActiveSubject()!;

  // Cells recently changed by someone else ("row:col" -> time the flash ends).
  const flashUntil = new Map<string, number>();

  // A colleague changed the cell with the open editor: the row takes it when the editor closes, so
  // that it says what the file and the student's row in another group say (review M6.3 m1).
  let missed = false;
  function onEditEnd(row: number): void {
    const student = students[row];
    if (!missed || !student) return;
    missed = false;
    void Store.getStudentScores(student.id, year, subject).then((rec) =>
      applyRemoteRecord(String(student.id), rec),
    );
  }

  // Apply a score file saved by another teacher to this student's row.
  function applyRemoteRecord(studentId: string, rec: ScoreRecord | null): void {
    const row = students.findIndex((st) => String(st.id) === String(studentId));
    if (row < 0 || grid.isDestroyed) return;
    const examScores = rec?.scores?.[exam.id] ?? {};
    const obsIds = rec?.observations?.[exam.id] ?? [];
    const editing = grid.getEditingCell();
    const isEditing = (col: number) => {
      const open = !!editing && editing[0] === row && editing[1] === col;
      missed ||= open;
      return open;
    };
    let changed = false;
    // An unsaved cell (its save failed) is replaced only by a value the colleague's file has
    // for it (3b n4); a file without one keeps the teacher's input and its mark, so the footer
    // and the cell keep saying "not saved" (review 53 M1).
    const keepUnsaved = (col: number, present: boolean) => !present && unsaved(row, col);
    const setCell = (col: number, value: CellValue, present: boolean) => {
      if (gridData[row]![col] === value) return;
      if (isEditing(col)) return;
      if (saving(row, col)) return;
      if (keepUnsaved(col, present)) return;
      gridData[row]![col] = value;
      clearUnsaved(students[row], col);
      flashUntil.set(`${row}:${col}`, Date.now() + REMOTE_FLASH_MS);
      changed = true;
    };
    exam.questions.forEach((q, qi) => {
      const v = examScores[q.id];
      setCell(
        firstQCol + qi,
        v === undefined ? '' : v === null ? 'N' : scoreCellText(v),
        v !== undefined,
      );
    });
    obsArr.forEach((o, oi) => setCell(obsStart + oi, obsIds.includes(o.id), obsIds.includes(o.id)));
    // Per mark: of two the one may be changed here while the colleague overwrote the other.
    const override = rec?.overrides?.[exam.id];
    if (!sameOverride(override, overrides[row])) {
      const mine = layout.gradeCols.filter(
        (col) =>
          saving(row, col) ||
          isEditing(col) ||
          keepUnsaved(col, markOf(override, niveauOf(col)) !== undefined),
      );
      const before = overrides[row];
      let next = override;
      for (const col of mine)
        next = withMark(next, niveauOf(col), markOf(before, niveauOf(col)), niveaus);
      overrides[row] = next;
      for (const col of layout.gradeCols) {
        if (mine.includes(col) || sameMarkOf(before, next, niveauOf(col))) continue;
        clearUnsaved(students[row], cellId(col));
        flashUntil.set(`${row}:${col}`, Date.now() + REMOTE_FLASH_MS);
        changed = true;
      }
    }
    if (!changed) return;
    refreshRow(row);
    const rows = [row, summaryIdx, stdIdx];
    setTimeout(() => {
      if (!grid.isDestroyed) grid.render({ rows });
    }, REMOTE_FLASH_MS + 50);
  }
  session.rowUpdaters.push(applyRemoteRecord);

  // ── Colleagues' cursors ───────────────────────────────────────────────────
  // Drawn as an overlay (thick coloured border + name flag) on the group's section, because
  // table cells clip their content.
  let remoteCursors: RemoteCursor[] = [];
  const layer = container.parentElement!;
  layer.style.position = 'relative';

  function cellOf({ studentId, questionId }: RemoteCursor): { row: number; col: number } | null {
    const row = students.findIndex((st) => String(st.id) === String(studentId));
    if (row < 0) return null;
    if (String(questionId).startsWith('obs:')) {
      const oi = obsArr.findIndex((o) => `obs:${o.id}` === questionId);
      return oi < 0 ? null : { row, col: obsStart + oi };
    }
    const qi = exam.questions.findIndex((q) => q.id === questionId);
    return qi < 0 ? null : { row, col: firstQCol + qi };
  }

  function drawCursors(): void {
    layer.querySelectorAll(':scope > .remote-cursor').forEach((n) => n.remove());
    if (grid.isDestroyed) return;
    const base = layer.getBoundingClientRect();
    for (const cursor of remoteCursors) {
      const cell = cellOf(cursor);
      const td = cell && grid.getCell(cell.row, cell.col);
      if (!td) continue;
      const r = td.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'remote-cursor';
      box.style.cssText =
        `left:${r.left - base.left}px;top:${r.top - base.top}px;` +
        `width:${r.width}px;height:${r.height}px;--cursor-color:${cursor.color}`;
      box.innerHTML = `<span class="remote-cursor-flag">${esc(cursor.name)}</span>`;
      layer.appendChild(box);
    }
  }

  session.cursorUpdaters.push((cursors) => {
    remoteCursors = cursors;
    drawCursors();
  });

  // ── Row status and highlight ──────────────────────────────────────────────
  const rowStatus: RowStatus[] = gridData.map((r) => computeRowStatus(r, exam));

  function decorate(td: HTMLTableCellElement, row: number, col: number): void {
    const flashEnd = flashUntil.get(`${row}:${col}`);
    const flashing = flashEnd !== undefined && flashEnd > Date.now();
    if (flashEnd !== undefined && !flashing) flashUntil.delete(`${row}:${col}`);
    if (flashing) td.style.boxShadow = `inset 0 0 0 2px ${session.remoteFlashColor}`;
    // A save of this cell failed: it is retried when the value is typed again.
    td.classList.toggle('cell-unsaved', row <= lastDataRow && unsaved(row, col));
    // The selection's cross-hair (G58): its row and column, stronger where they cross.
    const onRow = row === selectedCell.row;
    const onCol = col === selectedCell.col;
    td.classList.toggle('sc-locked', locked(row));
    td.classList.toggle('sc-ber-mark', col === session.berMarkCol);
    if (onRow && onCol) td.classList.add('sc-cross', 'sc-cross--both');
    else if (onRow || onCol) td.classList.add('sc-cross');
  }

  // "<n> leerlingen · alle scores ingevuld · <k> onvoldoendes (<p>%)" in the group's sticky
  // heading.
  const info = layer.querySelector<HTMLElement>('.sc-group-info');
  function updateInfo(): void {
    if (!info) return;
    const rows = gridData.slice(0, summaryIdx);
    const s = groupStatus(rows, exam);
    const n = students.length;
    const perMark = layout.gradeCols.flatMap((col) => {
      const text = failsText(rows.map((r) => r[col]));
      const niveau = niveauOf(col);
      return text ? [niveau ? `${niveau}: ${text}` : text] : [];
    });
    const fails = perMark.join(' · ');
    info.textContent = `${n} ${n === 1 ? 'leerling' : 'leerlingen'} · ${s.text}${fails ? ` · ${fails}` : ''}`;
    info.dataset.level = s.level;
  }
  updateInfo();

  // Recompute a student's row and the summary rows after a change, and redraw them (only
  // them: a modal can hold 10,000 cells).
  // During one paste, cut or Delete (`begin` and `end` of session.groupGrids) the summary rows and the
  // status line are recomputed once, at the end (review 25 m4); `batch` collects the changed rows.
  let batch: Set<number> | null = null;
  function refreshRow(row: number): void {
    rowStatus[row] = computeRowStatus(gridData[row], exam);
    recomputeRow(gridData, exam, row, O);
    refreshSummary([row]);
  }
  function refreshSummary(rows: number[]): void {
    if (batch) {
      rows.forEach((r) => batch!.add(r));
      return;
    }
    recomputeSummaryRow(gridData, summaryIdx, stdIdx, exam, O);
    grid.render({ rows: [...rows, summaryIdx, stdIdx] });
    updateInfo();
  }

  const sync: GroupGridSync = {
    show(studentId, change) {
      const row = students.findIndex((st) => String(st.id) === studentId);
      if (row < 0 || grid.isDestroyed) return;
      if ('overwritten' in change) overrides[row] = change.override;
      else gridData[row]![change.col] = change.value;
      if ('col' in change && obsCol(change.col))
        refreshSummary([row]); // the ticked count
      else refreshRow(row);
    },
    begin: () => (batch = new Set()),
    end() {
      const changed = batch;
      batch = null;
      if (changed?.size && !grid.isDestroyed) refreshSummary([...changed]);
    },
    recompute() {
      if (grid.isDestroyed) return;
      for (let row = firstDataRow; row <= lastDataRow; row++) recomputeRow(gridData, exam, row, O);
      recomputeSummaryRow(gridData, summaryIdx, stdIdx, exam, O);
      grid.render();
      updateInfo();
    },
  };
  session.groupGrids.push(sync);
  /** In every row of the student, also in another group. */
  const showEverywhere = (student: Student, change: Parameters<GroupGridSync['show']>[1]) =>
    session.groupGrids.forEach((g) => g.show(String(student.id), change));

  // ── Scores ────────────────────────────────────────────────────────────────
  // Typed, pasted or cleared in a question cell. The cell shows the new value at once; the
  // save is queued (saveCell), so fast entry is never lost (U2).
  function scoreTyped(row: number, col: number, oldVal: CellValue, newVal: CellValue): void {
    const student = students[row];
    const q = exam.questions[col - firstQCol];
    if (!student || !q) return;
    const next = normalizeScore(newVal);
    const before = normalizeScore(oldVal).cell;
    // Unchanged: nothing to do, unless the last save of this cell failed.
    if (next.cell === before && !unsaved(row, col)) return;

    // Undo/redo only apply while the cell still holds the value this entry left behind (a
    // colleague may have changed it).
    // Decision 181: the cell's "Ongeldige score" toast stays until the cell is valid or empty.
    const invalidKey = `invalid-score:${exam.id}:${student.id}:${q.id}`; // review 53b m2
    const applyScore = (str: CellValue) => {
      const { cell, value } = normalizeScore(str);
      if (!isInvalidScore(cell, q)) closePersistent(invalidKey);
      showEverywhere(student, { col, value: cell });
      return save(row, col, () => Store.setScore(student.id, exam.id, q.id, value, year, subject));
    };
    pushHistory({
      undo: () =>
        gridData[row]![col] === next.cell
          ? applyScore(oldVal)
          : changedInBackground('ongedaan gemaakt'),
      redo: () =>
        gridData[row]![col] === before
          ? applyScore(newVal)
          : changedInBackground('opnieuw uitgevoerd'),
    });
    void applyScore(newVal);
    // Anything that is not empty, N or a number 0…max is reported (and stays red).
    if (isInvalidScore(next.cell, q)) {
      persistentError(
        `Ongeldige score "${next.cell}" voor vraag ${examQuestionLabels(exam).get(q.id) ?? q.id} (max ${formatNumber(q.max_points)}). Controleer en herstel.`,
        invalidKey,
      );
    }
  }

  // ── Observaties ───────────────────────────────────────────────────────────
  // Check or uncheck observatie obsIdx for the student on `row`: undoable and saved at once.
  // Used by the checkboxes, the 0/1 keys, F1, F2, … and paste.
  function setObs(row: number, obsIdx: number, checked: boolean): void {
    const col = obsStart + obsIdx;
    const obs = obsArr[obsIdx];
    const student = students[row];
    if (!obs || !student || locked(row)) return;
    const prevVal = gridData[row]![col] === true;
    const apply = (val: boolean) => {
      showEverywhere(student, { col, value: val });
      return save(row, col, () =>
        Store.setObservation(student.id, exam.id, obs.id, val, year, subject),
      );
    };
    pushHistory({
      undo: () =>
        gridData[row]![col] === checked ? apply(prevVal) : changedInBackground('ongedaan gemaakt'),
      redo: () =>
        gridData[row]![col] === prevVal
          ? apply(checked)
          : changedInBackground('opnieuw uitgevoerd'),
    });
    void apply(checked);
  }

  // ── Overwritten grades ────────────────────────────────────────────────────
  // Set (cijfer) or remove (null) the overwritten grade of the student on `row`, of two marks the
  // one of this column: undoable and saved at once. `berekend` remembers the calculated grade, so a
  // later change of it can be flagged.
  function setGradeOverride(row: number, col: number, cijfer: number | null): void {
    const student = students[row];
    const niveau = niveauOf(col);
    if (!student || locked(row) || !hasMark(gridData, row, niveau)) return;
    const prev = overrides[row];
    const calc = infoOf(row, col)?.calculatedGrade ?? null;
    const mark: MarkOverride | undefined = cijfer === null ? undefined : { cijfer, berekend: calc };
    const next = withMark(prev, niveau, mark, niveaus);
    // On what is there now, here and in the file: of two marks the other one may have changed.
    const apply = (from: Override | undefined, to: Override | undefined) => {
      const edit = (now: Override | undefined) =>
        sameOverride(now, from) ? to : withMark(now, niveau, markOf(to, niveau), niveaus);
      showEverywhere(student, { overwritten: true, override: edit(overrides[row]) });
      return save(row, col, () => Store.updateOverride(student.id, exam.id, edit, year, subject));
    };
    pushHistory({
      undo: () =>
        sameMarkOf(overrides[row], next, niveau)
          ? apply(next, prev)
          : changedInBackground('ongedaan gemaakt'),
      redo: () =>
        sameMarkOf(overrides[row], prev, niveau)
          ? apply(prev, next)
          : changedInBackground('opnieuw uitgevoerd'),
    });
    void apply(prev, next);
  }

  // Typed into a Cijfer cell: a grade overwrites, empty restores the calculated one.
  function gradeTyped(row: number, col: number, oldVal: CellValue, newVal: CellValue): void {
    const raw = String(newVal ?? '').trim();
    const prev = markOf(overrides[row], niveauOf(col));
    const retry = unsaved(row, col);
    if (raw === '') {
      if (prev || retry) setGradeOverride(row, col, null);
      return; // the calculated grade can't be removed
    }
    const cijfer = parseGradeInput(raw);
    if (isNaN(cijfer)) {
      toast(`Ongeldig cijfer "${raw}": vul een cijfer van 1,0 tot en met 10,0 in.`, 'error');
      return;
    }
    // Unchanged: nothing to do, except confirming a flagged override again, which accepts the
    // new calculated grade, or retrying a failed save.
    const unchanged = prev ? cijfer === prev.cijfer : raw === String(oldVal ?? '').trim();
    if (unchanged && !infoOf(row, col)?.stale && !retry) return;
    setGradeOverride(row, col, cijfer);
  }

  // Edits from the grid: typed, pasted (also into observaties, U4), cut or cleared. One
  // paste, cut or Delete is one undo step.
  function onGridChange(changes: CellChange[]): void {
    session.groupGrids.forEach((g) => g.begin());
    try {
      asOneStep(() => {
        for (const { row, col, oldValue, newValue } of changes) {
          if (row > lastDataRow || locked(row)) continue;
          if (isGradeCol(layout, col)) {
            if (hasMark(gridData, row, niveauOf(col))) gradeTyped(row, col, oldValue, newValue);
          } else if (qCol(col)) scoreTyped(row, col, oldValue, newValue);
          else if (obsCol(col)) setObs(row, col - obsStart, newValue === true);
        }
      });
    } finally {
      session.groupGrids.forEach((g) => g.end());
    }
  }

  // Right-click on an overwritten grade: "Berekend cijfer herstellen".
  // Shift+F10 or the menu key on the focused grid: the current cell (review 1.0 n45).
  const onMenuRequest = (e: MouseEvent | KeyboardEvent): void => {
    const pointed = e instanceof MouseEvent ? (e.target as Element).closest('td') : null;
    const selected = pointed || grid.isDestroyed ? null : grid.getSelected();
    const td = pointed ?? (selected ? grid.getCell(selected[0], selected[1]) : null);
    if (!td || grid.isDestroyed) return;
    const coords = grid.getCoords(td);
    if (!coords || coords.row < 0 || coords.row >= summaryIdx) return;
    const { row, col } = coords;
    if (!isGradeCol(layout, col) || locked(row) || !hasMark(gridData, row, niveauOf(col))) return;
    const ov = markOf(overrides[row], niveauOf(col));
    if (!ov) return;
    e.preventDefault();
    const items: CellMenuItem[] = [
      {
        icon: '↺',
        label: 'Berekend cijfer herstellen',
        run: () => setGradeOverride(row, col, null),
      },
    ];
    // Accepting the new calculated grade = setting the same grade again.
    if (infoOf(row, col)?.stale) {
      items.push({
        icon: '✓',
        label: 'Waarschuwing negeren',
        run: () => setGradeOverride(row, col, ov.cijfer),
      });
    }
    if (pointed && e instanceof MouseEvent) showCellMenu(e.clientX, e.clientY, items);
    else {
      const r = td.getBoundingClientRect();
      showCellMenu(r.left, r.bottom, items);
    }
  };
  container.addEventListener('contextmenu', onMenuRequest);
  // WebKit (macOS) sends no `contextmenu` for Shift+F10.
  container.addEventListener('keydown', (e) => {
    if (e.key === 'F10' && e.shiftKey) onMenuRequest(e);
  });

  const columns = gridColumns({ exam, obs: obsArr, data: gridData, layout, rowStatus, decorate });

  // ── Keyboard (grid-keys.ts) ────────────────────────────────────────────────
  const onKeyDown = gridKeyHandler({
    layout,
    gridData,
    editableCols,
    qCol,
    obsCol,
    firstEmptyQ,
    goTo,
    setObs,
    onGridChange,
    numpadDotIsN: () => session.numpadDotIsN,
    grid: () => grid,
  });

  const grid = createScoreGrid(container, {
    data: gridData as CellValue[][],
    columns,
    isEditable(row, col) {
      if (row === summaryIdx || row === stdIdx || locked(row)) return false;
      // Score cols, observaties, and Cijfer (typing there overwrites the grade).
      if (isGradeCol(layout, col)) return hasMark(gridData, row, niveauOf(col));
      return qCol(col) || obsCol(col);
    },
    renderCell(td, row, col, value) {
      columns[col]?.render(td, row, col, value);
    },
    onChange: onGridChange,
    onEditEnd,
    onSelect(row, col) {
      const student = row < summaryIdx ? students[row] : undefined;
      if (student) {
        const q = exam.questions[col - firstQCol];
        const o = obsArr[col - obsStart];
        if (qCol(col) && q) Presence.setPosition(student.id, q.id);
        else if (obsCol(col) && o) Presence.setPosition(student.id, `obs:${o.id}`);
      }
      // Redraw the cross-hair (G58): the old and the new row and column.
      const prev = selectedCell;
      selectedCell = { row, col };
      grid.render({ rows: [prev.row, row], cols: [prev.col, col] });
    },
    onRender() {
      if (remoteCursors.length) drawCursors();
    },
    onKeyDown,
  });

  return grid;
}
