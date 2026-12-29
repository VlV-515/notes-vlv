/** What the formatted view builds with whole lines: parts that fold, and tables with cells to write in. */
import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension, Facet, type Range, StateField, Transaction } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { t } from './i18n.svelte';
import { renderLine } from './render';
import { button, sign } from './signs';
import { cellText, type Change, changeTable, readTable, type Table, writeTable } from './table';
import { findToggles, quoted, type Toggles } from './toggles';

// Parts that fold

class Arrow extends WidgetType {
  constructor(readonly open: boolean) { super(); }
  eq(other: Arrow) { return other.open === this.open; }
  toDOM(view: EditorView) {
    const arrow = document.createElement('button');
    arrow.type = 'button';
    arrow.className = 'cm-arrow';
    arrow.setAttribute('aria-expanded', String(this.open));
    arrow.setAttribute('aria-label', t(this.open ? 'fold' : 'unfold'));
    arrow.title = t(this.open ? 'fold' : 'unfold');
    arrow.append(sign('arrow', 16));
    arrow.onmousedown = (event) => event.preventDefault();
    arrow.onclick = () => flip(view, view.posAtDOM(arrow));
    return arrow;
  }
  ignoreEvent() { return true; }
}
const arrows = { true: new Arrow(true), false: new Arrow(false) };

/** Opens or closes the toggle whose title is in the line of `at`. */
export function flip(view: EditorView, at: number): boolean {
  const { state } = view;
  const line = state.doc.lineAt(at);
  const toggle = state.field(toggles).list.find((one) => one.line === line.number);
  if (!toggle || state.readOnly) return false;
  const from = line.from + line.text.indexOf('[!toggle]') + 9;
  const end = state.doc.line(toggle.last).to;
  const { head } = state.selection.main;
  const hidden = toggle.open && head > line.to && head <= end;
  view.dispatch({ changes: { from, to: from + 1, insert: toggle.open ? '-' : '+' }, selection: hidden ? { anchor: line.to } : undefined, annotations: Transaction.addToHistory.of(false) });
  return true;
}

export const toggles = StateField.define<Toggles>({
  create: (state) => findToggles(state.doc),
  update: (value, tr) => (tr.docChanged ? findToggles(tr.state.doc) : value),
});

const hide = Decoration.replace({});

function toggleParts(state: EditorState, fold: boolean): Range<Decoration>[] {
  const found: Range<Decoration>[] = [];
  const { list, depths } = state.field(toggles);
  const heads = new Map(list.map((toggle) => [toggle.line, toggle]));
  let after = 0;
  for (const [number, depth] of depths) {
    if (number <= after) continue;
    const line = state.doc.line(number);
    const head = heads.get(number);
    const level = head ? depth - 1 : depth;
    found.push(Decoration.line({ class: head ? 'cm-toggle' : 'cm-inside', attributes: { style: `--depth: ${level}` } }).range(line.from));
    if (head) {
      found.push(Decoration.replace({ widget: arrows[`${head.open || !fold}`] }).range(line.from, line.from + head.mark));
      if (fold && !head.open && head.last > head.line) {
        after = head.last;
        found.push(hide.range(line.to, state.doc.line(after).to));
      }
    } else {
      const end = quoted(line.text, depth);
      if (end) found.push(hide.range(line.from, line.from + end));
    }
  }
  return found;
}

// Tables

const parts = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('.cm-cell')];

class Grid extends WidgetType {
  constructor(readonly source: string, readonly table: Table) { super(); }
  eq(other: Grid) { return other.source === this.source; }
  get columns() { return this.table.align.length; }

  toDOM(view: EditorView) {
    const box = document.createElement('div');
    box.className = 'cm-grid';
    const scroll = document.createElement('div');
    scroll.className = 'cm-grid-scroll';
    const grid = document.createElement('table');
    this.table.rows.forEach((cells, r) => {
      const row = grid.insertRow();
      cells.forEach((_, c) => {
        const holder = document.createElement(r ? 'td' : 'th');
        const cell = document.createElement('div');
        cell.className = 'cm-cell';
        cell.setAttribute('role', 'textbox');
        cell.setAttribute('aria-label', t('cell', { row: r + 1, column: c + 1 }));
        cell.dataset.row = String(r);
        cell.dataset.column = String(c);
        if (!view.state.readOnly) cell.contentEditable = 'plaintext-only';
        holder.append(cell);
        row.append(holder);
      });
    });
    scroll.append(grid);
    box.append(scroll);
    this.fill(box);
    if (!view.state.readOnly) {
      box.append(this.tools(view, box));
      box.addEventListener('input', (event) => write(view, box, event.target as HTMLElement));
      box.addEventListener('keydown', (event) => key(view, box, event));
      box.addEventListener('focusin', (event) => {
        const cell = event.target as HTMLElement;
        if (cell.classList.contains('cm-cell')) show(cell, true);
      });
      box.addEventListener('focusout', (event) => {
        const cell = event.target as HTMLElement;
        if (cell.classList.contains('cm-cell')) show(cell, false);
      });
      box.addEventListener('paste', (event) => {
        event.preventDefault();
        event.stopPropagation();
        document.execCommand('insertText', false, (event.clipboardData?.getData('text/plain') ?? '').replace(/\s*[\r\n]+\s*/g, ' '));
      });
    }
    return box;
  }

  updateDOM(box: HTMLElement) {
    const cells = parts(box);
    if (cells.length !== this.table.rows.length * this.columns || box.querySelector('tr')?.cells.length !== this.columns) return false;
    this.fill(box);
    return true;
  }

  /** Puts the text of each cell, except where it is being written. */
  fill(box: HTMLElement) {
    const words = this.table.rows.flat();
    parts(box).forEach((cell, i) => {
      const { text } = words[i]!;
      cell.style.textAlign = this.table.align[i % this.columns] || 'left';
      const written = cell.dataset.text === text;
      cell.dataset.text = text;
      if (cell === document.activeElement) {
        if (cell.textContent!.trim() !== text) show(cell, true);
      } else if (!written) show(cell, false);
    });
  }

  tools(view: EditorView, box: HTMLElement) {
    const tools = document.createElement('div');
    tools.className = 'cm-grid-tools';
    const change = (what: Change) => () => {
      const cell = (box.contains(document.activeElement) && document.activeElement?.closest<HTMLElement>('.cm-cell')) || parts(box).at(-1)!;
      alter(view, box, what, Number(cell.dataset.row), Number(cell.dataset.column));
    };
    const one = (name: Parameters<typeof button>[0], label: string, run: () => void, text = '') => {
      const made = button(name, label, run);
      if (text) made.append(text);
      tools.append(made);
    };
    one('plus', t('addRow'), change('row'), t('row'));
    one('plus', t('addColumn'), change('column'), t('column'));
    one('align', t('alignColumn'), change('align'));
    one('row', t('deleteRow'), change('no-row'));
    one('column', t('deleteColumn'), change('no-column'));
    one('trash', t('deleteTable'), () => replace(view, box, null));
    return tools;
  }

  ignoreEvent() { return true; }
  get estimatedHeight() { return this.table.rows.length * 38 + 40; }
}

/** The signs of a cell are only seen while writing in it. */
function show(cell: HTMLElement, writing: boolean) {
  const text = cell.dataset.text ?? '';
  if (!writing) return renderLine(text, cell);
  if (cell.textContent === text && !cell.firstElementChild) return;
  cell.textContent = text;
  getSelection()?.selectAllChildren(cell);
  getSelection()?.collapseToEnd();
}

/** Where the table of a widget is now, and what it says. */
function tableAt(view: EditorView, box: HTMLElement) {
  const from = view.posAtDOM(box);
  for (let node = syntaxTree(view.state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'Table' || node.from !== from) continue;
    const source = view.state.sliceDoc(from, node.to);
    const table = readTable(source);
    if (table) return { from, to: node.to, source, table };
  }
  return null;
}

function write(view: EditorView, box: HTMLElement, cell: HTMLElement) {
  const found = tableAt(view, box);
  if (!found) return;
  const { from, to, table } = found;
  const [r, c] = [Number(cell.dataset.row), Number(cell.dataset.column)];
  const old = table.rows[r]?.[c];
  if (!old) return;
  const text = cellText(cell.textContent ?? '');
  if (old.from < 0) {
    const words = table.rows.map((row, i) => row.map((one, j) => (i === r && j === c ? (cell.textContent ?? '') : one.text)));
    view.dispatch({ changes: { from, to, insert: writeTable(words, table.align) }, userEvent: 'input.type' });
    return;
  }
  // Only what changed, so undo goes step by step.
  const before = view.state.sliceDoc(from + old.from, from + old.to);
  let start = 0;
  while (start < Math.min(before.length, text.length) && before[start] === text[start]) start++;
  let end = 0;
  while (end < Math.min(before.length, text.length) - start && before.at(-1 - end) === text.at(-1 - end)) end++;
  if (before === text) return;
  view.dispatch({ changes: { from: from + old.from + start, to: from + old.to - end, insert: text.slice(start, text.length - end) }, userEvent: 'input.type' });
}

function alter(view: EditorView, box: HTMLElement, what: Change, row: number, column: number) {
  const found = tableAt(view, box);
  if (!found) return;
  const next = changeTable(found.table, what, row, column);
  replace(view, box, next && next.text);
  if (next) enterTable(view, found.from, next.row, next.column);
}

function replace(view: EditorView, box: HTMLElement, text: string | null) {
  const found = tableAt(view, box);
  if (!found) return;
  view.dispatch({ changes: { from: found.from, to: found.to, insert: text ?? '' }, userEvent: 'input' });
  if (text === null) {
    view.dispatch({ selection: { anchor: found.from } });
    view.focus();
  }
}

/** Puts the cursor in a cell. Negative numbers count from the end. */
export function enterTable(view: EditorView, from: number, row = 0, column = 0): boolean {
  const box = [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-grid')].find((one) => view.posAtDOM(one) === from);
  if (!box) return false;
  const cells = parts(box);
  const columns = box.querySelector('tr')!.cells.length;
  const at = (row < 0 ? cells.length / columns + row : row) * columns + (column < 0 ? columns + column : column);
  cells[at]?.focus();
  return !!cells[at];
}

/** Leaves the table for the line before or after it, which is made if there is none. */
function leave(view: EditorView, box: HTMLElement, side: 1 | -1) {
  const found = tableAt(view, box);
  if (!found) return;
  const { doc } = view.state;
  if (side > 0) {
    if (found.to === doc.length) view.dispatch({ changes: { from: found.to, insert: '\n' }, userEvent: 'input' });
    view.dispatch({ selection: { anchor: found.to + 1 }, scrollIntoView: true });
  } else {
    if (!found.from) view.dispatch({ changes: { from: 0, insert: '\n' }, userEvent: 'input' });
    view.dispatch({ selection: { anchor: Math.max(0, found.from - 1) }, scrollIntoView: true });
  }
  view.focus();
}

function key(view: EditorView, box: HTMLElement, event: KeyboardEvent) {
  const cell = event.target as HTMLElement;
  if (!cell.classList.contains('cm-cell') || event.isComposing) return;
  const cells = parts(box);
  const columns = box.querySelector('tr')!.cells.length;
  const at = cells.indexOf(cell);
  const last = at >= cells.length - columns;
  const step = (to: number) => cells[to]?.focus();
  if (event.key === 'Tab') {
    if (event.shiftKey) at ? step(at - 1) : leave(view, box, -1);
    else if (at < cells.length - 1) step(at + 1);
    else {
      const row = cells.length / columns;
      alter(view, box, 'row', row - 1, 0);
      const found = tableAt(view, box);
      if (found) enterTable(view, found.from, row, 0);
    }
  } else if (event.key === 'Enter') {
    if (last) alter(view, box, 'row', Math.floor(at / columns), at % columns);
    else step(at + columns);
  } else if (event.key === 'ArrowDown') last ? leave(view, box, 1) : step(at + columns);
  else if (event.key === 'ArrowUp') at < columns ? leave(view, box, -1) : step(at - columns);
  else if (event.key === 'Escape') leave(view, box, 1);
  else return;
  event.preventDefault();
  event.stopPropagation();
}

function tables(state: EditorState): Range<Decoration>[] {
  const found: Range<Decoration>[] = [];
  const { head } = state.selection.main;
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    // Written by hand, it stays as text until the cursor leaves.
    if (node.name !== 'Table' || (head > node.from && head <= node.to) || state.doc.lineAt(node.from).from !== node.from) continue;
    const source = state.sliceDoc(node.from, node.to);
    const table = readTable(source);
    if (table) found.push(Decoration.replace({ widget: new Grid(source, table), block: true }).range(node.from, node.to));
  }
  return found;
}

/** From the line of the cursor, the arrow keys go into a table next to it. */
export function intoTable(view: EditorView, side: 1 | -1): boolean {
  const { state } = view;
  const { main } = state.selection;
  if (!main.empty) return false;
  const line = state.doc.lineAt(main.head);
  const number = line.number + side;
  if (number < 1 || number > state.doc.lines) return false;
  const next = state.doc.line(number);
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === 'Table' && node.from <= next.from && node.to >= next.to) return enterTable(view, node.from, side > 0 ? 0 : -1);
  }
  return false;
}

// Both

/** Whether parts can be closed and tables written. The view of the history shows everything. */
const whole = Facet.define<boolean, boolean>({ combine: (values) => values.at(-1) ?? true });

const field = StateField.define<DecorationSet>({
  create: build,
  update: (value, tr) => (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? build(tr.state) : value),
  provide: (one) => [EditorView.decorations.from(one), EditorView.atomicRanges.of((view) => view.state.field(one))],
});
function build(state: EditorState): DecorationSet {
  const full = state.facet(whole);
  return Decoration.set([...toggleParts(state, full), ...(full ? tables(state) : [])], true);
}

export const blocks = (full = true): Extension => [whole.of(full), toggles, field];
