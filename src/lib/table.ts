/** Tables of Markdown: reading their cells, and writing them after a change. */
export type Align = '' | 'left' | 'center' | 'right';
export interface Cell { text: string; from: number; to: number }
export interface Table {
  /** The first one is the header. All have the same cells; one that is not written has `from` -1. */
  rows: Cell[][];
  align: Align[];
}

const plain = (text: string) => text.replaceAll('\\|', '|');
/** A cell is one line, and `|` would end it. */
export const cellText = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim().replaceAll('\\|', '|').replaceAll('|', '\\|');

function cells(line: string, offset: number): Cell[] {
  const cuts = [...line.matchAll(/\\.|\|/g)].filter(([sign]) => sign === '|').map((one) => one.index);
  const start = /^\s*\|/.test(line) ? cuts.shift()! + 1 : 0;
  const ends = cuts.length && !line.slice(cuts.at(-1)! + 1).trim() ? cuts : [...cuts, line.length];
  let from = start;
  return ends.map((end) => {
    const inside = line.slice(from, end);
    const text = inside.trim();
    const at = from + (text ? inside.indexOf(text) : Math.min(1, inside.length));
    from = end + 1;
    return { text: plain(text), from: offset + at, to: offset + at + text.length };
  });
}

export function readTable(source: string): Table | null {
  let offset = 0;
  const lines = source.split('\n').map((line) => {
    const row = cells(line, offset);
    offset += line.length + 1;
    return row;
  });
  const [head, marks, ...body] = lines;
  if (!head?.length || !marks || marks.length !== head.length || !marks.every(({ text }) => /^:?-+:?$/.test(text))) return null;
  const align = marks.map(({ text }): Align => (text.endsWith(':') ? (text.startsWith(':') ? 'center' : 'right') : text.startsWith(':') ? 'left' : ''));
  const rows = [head, ...body].map((row) => head.map((_, i) => row[i] ?? { text: '', from: -1, to: -1 }));
  return { rows, align };
}

export function writeTable(rows: string[][], align: Align[]): string {
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const marks = align.map((one) => ({ '': '---', left: ':---', center: ':---:', right: '---:' })[one]);
  const [head = [], ...body] = rows.map((row) => row.map(cellText));
  return [line(head), line(marks), ...body.map(line)].join('\n');
}

export type Change = 'row' | 'column' | 'no-row' | 'no-column' | 'align';

/** The table after a change next to a cell, and the cell to go on from. `null` when nothing is left. */
export function changeTable({ rows, align }: Table, change: Change, row: number, column: number): { text: string; row: number; column: number } | null {
  let words = rows.map((cells) => cells.map((cell) => cell.text));
  let sides = [...align];
  if (change === 'row') words.splice(++row, 0, align.map(() => ''));
  if (change === 'column') {
    words.forEach((cells) => cells.splice(column + 1, 0, ''));
    sides.splice(++column, 0, '');
  }
  if (change === 'no-row') {
    words = words.filter((_, i) => i !== row);
    if (!words.length) return null;
    row = Math.min(row, words.length - 1);
  }
  if (change === 'no-column') {
    words = words.map((cells) => cells.filter((_, i) => i !== column));
    sides = sides.filter((_, i) => i !== column);
    if (!sides.length) return null;
    column = Math.min(column, sides.length - 1);
  }
  if (change === 'align') sides[column] = { '': 'center' as const, left: 'center' as const, center: 'right' as const, right: '' as const }[sides[column]!];
  return { text: writeTable(words, sides), row, column };
}
