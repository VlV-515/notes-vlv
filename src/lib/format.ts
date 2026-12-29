/** The buttons that write Markdown. Each one returns the change, so it can be tested without a window. */
import { EditorSelection, type EditorState, type Line, type TransactionSpec } from '@codemirror/state';

export type Block = 'bullets' | 'numbers' | 'tasks' | 'quote';

/** Puts a mark around the selection or the word at the cursor, or takes it away. */
export function wrap(state: EditorState, mark: string): TransactionSpec {
  const size = mark.length;
  return state.changeByRange((range) => {
    const { from, to } = range.empty ? (state.wordAt(range.head) ?? range) : range;
    const text = state.sliceDoc(from, to);
    const around = (at: number) => state.sliceDoc(Math.max(0, at), at + size);
    // `*` is also half of `**`.
    const alone = (at: number, side: number) => size > 1 || state.sliceDoc(at + side, at + side + 1) !== mark;
    if (around(from - size) === mark && around(to) === mark && ((alone(from - size, -1) && alone(to, 1)) || (state.sliceDoc(Math.max(0, from - 3), from) === '***'))) {
      const changes = [{ from: from - size, to: from }, { from: to, to: to + size }];
      return { changes, range: EditorSelection.range(range.anchor - size, range.head - size) };
    }
    if (text.length > 2 * size && text.startsWith(mark) && text.endsWith(mark) && (size > 1 || text[1] !== mark)) {
      return { changes: { from, to, insert: text.slice(size, -size) }, range: EditorSelection.range(from, to - 2 * size) };
    }
    const changes = [{ from, insert: mark }, { from: to, insert: mark }];
    return { changes, range: EditorSelection.range(range.anchor + size, range.head + size) };
  });
}

function lines(state: EditorState): Line[] {
  const found = new Map<number, Line>();
  for (const { from, to } of state.selection.ranges) {
    for (let at = state.doc.lineAt(from); ; at = state.doc.line(at.number + 1)) {
      found.set(at.number, at);
      if (at.to >= to || at.number === state.doc.lines) break;
    }
  }
  return [...found.values()];
}

/** None, large, medium, small, and none again. */
export function heading(state: EditorState): TransactionSpec {
  const all = lines(state);
  const level = /^(#{1,6}) /.exec(all[0]!.text)?.[1]!.length ?? 0;
  const insert = level >= 3 ? '' : `${'#'.repeat(level + 1)} `;
  const changes = all.map(({ from, text }) => ({ from, to: from + (/^#{1,6} /.exec(text)?.[0].length ?? 0), insert }));
  return keepCursor(state, changes);
}

const START = /^(\s*)(?:(- \[[ xX]\] )|([-*+] )|(\d+[.)] )|(> ))?/;

/** Makes the lines of the selection a list or a quote, or plain text if they already are. */
export function block(state: EditorState, kind: Block): TransactionSpec {
  const all = lines(state);
  const used = all.filter((line) => line.text.trim() || all.length === 1);
  const which = { tasks: 2, bullets: 3, numbers: 4, quote: 5 }[kind];
  const off = used.every((line) => START.exec(line.text)![which]);
  const changes = used.map(({ from, text }, i) => {
    const [whole, space = ''] = START.exec(text)!;
    const mark = { tasks: '- [ ] ', bullets: '- ', numbers: `${i + 1}. `, quote: '> ' }[kind];
    return { from: from + space.length, to: from + whole.length, insert: off ? '' : mark };
  });
  return keepCursor(state, changes);
}

export function link(state: EditorState): TransactionSpec {
  const { from, to } = state.selection.main;
  const text = state.sliceDoc(from, to);
  const start = 'https://';
  if (/^(https?:\/\/|mailto:)\S+$/.test(text)) {
    return { changes: { from, to, insert: `[](${text})` }, selection: { anchor: from + 1 } };
  }
  const address = from + text.length + 3;
  return { changes: { from, to, insert: `[${text}](${start})` }, selection: text ? { anchor: address, head: address + start.length } : { anchor: from + 1 } };
}

/** Marks or clears the box of a task. `at` is anywhere in its line. */
export function tick(state: EditorState, at: number): TransactionSpec | null {
  const line = state.doc.lineAt(at);
  const box = /^\s*(?:> ?)*(?:[-*+]|\d+[.)]) \[([ xX])\]/.exec(line.text);
  if (!box) return null;
  const from = line.from + box[0].length - 2;
  return { changes: { from, to: from + 1, insert: box[1] === ' ' ? 'x' : ' ' } };
}

function keepCursor(state: EditorState, changes: { from: number; to: number; insert: string }[]): TransactionSpec {
  const set = state.changes(changes);
  return { changes: set, selection: state.selection.map(set, 1) };
}
