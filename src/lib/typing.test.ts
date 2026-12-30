import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState, Text, type TransactionSpec } from '@codemirror/state';
import { expect, test } from 'vitest';
import { support } from './markdown';
import { changeTable, readTable, writeTable } from './table';
import { findToggles } from './toggles';
import { backspace, enter, insertBlock, shorten } from './typing';

/** `|` is the cursor. */
function state(marked: string) {
  const anchor = marked.indexOf('¦');
  const made = EditorState.create({ doc: marked.replace('¦', ''), selection: { anchor }, extensions: support() });
  ensureSyntaxTree(made, made.doc.length, 1000);
  return made;
}
function after(from: EditorState, change: TransactionSpec | null) {
  if (!change) return null;
  const { doc, selection } = from.update(change).state;
  return `${doc.sliceString(0, selection.main.head)}¦${doc.sliceString(selection.main.head)}`;
}
/** The text once the last sign was written. */
const typed = (marked: string) => { const from = state(marked); return after(from, shorten(from, marked[marked.indexOf('¦') - 1]!)); };
const run = (work: (state: EditorState) => TransactionSpec | null, marked: string) => { const from = state(marked); return after(from, work(from)); };

test('signs at the start of a line become blocks', () => {
  expect(typed('[] ¦')).toBe('- [ ] ¦');
  expect(typed('- [] ¦milk')).toBe('- [ ] ¦milk');
  expect(typed('[x] ¦')).toBe('- [x] ¦');
  expect(typed('one\n> ¦')).toBe('one\n> [!toggle]+ ¦');
  expect(typed('> > ¦')).toBe('> > [!toggle]+ ¦');
  expect(typed('" ¦words')).toBe('> ¦words');
  expect(typed('* ¦')).toBe('- ¦');
  expect(typed('> [] ¦')).toBe('> - [ ] ¦');
});

test('signs in the middle of a line, or in code, stay', () => {
  for (const text of ['a [] ¦', 'five > ¦', '```\n[] ¦\n```', '- > ¦', '# ¦', '- ¦']) expect(typed(text)).toBeNull();
});

test('three dashes are a line, also under a paragraph', () => {
  expect(typed('---¦')).toBe('---\n¦');
  expect(typed('text\n---¦')).toBe('text\n\n---\n¦');
});

test('enter goes in and out of a part that folds', () => {
  expect(run(enter, '> [!toggle]+ Title¦')).toBe('> [!toggle]+ Title\n> ¦');
  expect(run(enter, '> [!toggle]- Title¦\n> hidden\nrest')).toBe('> [!toggle]- Title\n> hidden\n> [!toggle]+ ¦\nrest');
  expect(run(enter, '> [!toggle]- Ti¦tle\n> hidden')).toBe('> [!toggle]- Ti\n> hidden\n> [!toggle]+ ¦tle');
  expect(run(enter, '> [!toggle]+ Title\n> ¦')).toBe('> [!toggle]+ Title\n\n¦');
  expect(run(enter, '> [!toggle]+ ¦')).toBe('¦');
  expect(run(enter, '> quote¦')).toBeNull();
  expect(run(backspace, '> [!toggle]+ ¦Title\n> one\n> > two\nrest')).toBe('¦Title\none\n> two\nrest');
});

test('enter closes the code and builds the table', () => {
  expect(run(enter, '```js¦')).toBe('```js\n¦\n```\n');
  expect(run(enter, '```js¦\n```')).toBeNull();
  expect(run(enter, '```\ncode\n```¦')).toBeNull();
  expect(run(enter, '| a | b |¦')).toBe('| a | b |\n| --- | --- |\n|  |  |\n¦\n');
});

test('blocks take an empty line or go under the text', () => {
  expect(run((state) => insertBlock(state, 'code'), '¦')).toBe('```\n¦\n```\n');
  expect(run((state) => insertBlock(state, 'toggle'), 'one¦\ntwo')).toBe('one\n> [!toggle]+ ¦\ntwo');
  expect(run((state) => insertBlock(state, 'divider'), 'one¦')).toBe('one\n\n---\n¦');
  expect(run((state) => insertBlock(state, 'table'), 'one¦')).toBe('one\n\n|  |  |\n| --- | --- |\n|  |  |\n¦\n');
});

test('toggles hold the lines with their quote marks', () => {
  const { list, depths } = findToggles(state('¦> [!toggle]+ A\n> one\n> > [!toggle]- B\n> > two\n> three\n> [!toggle]+ C\nout').doc);
  expect(list.map(({ line, depth, open, last }) => [line, depth, open, last])).toEqual([[1, 1, true, 5], [3, 2, false, 4], [6, 1, true, 6]]);
  expect([...depths]).toEqual([[1, 1], [2, 1], [3, 2], [4, 2], [5, 1], [6, 1]]);
});

test('a table is read, changed and written again', () => {
  const source = '| a | b \\| c |\n|:-:|--:|\n| 1 |\n|  | 2 |';
  const table = readTable(source)!;
  expect(table.align).toEqual(['center', 'right']);
  expect(table.rows.map((row) => row.map(({ text }) => text))).toEqual([['a', 'b | c'], ['1', ''], ['', '2']]);
  for (const cell of table.rows.flat()) if (cell.from >= 0) expect(source.slice(cell.from, cell.to).replace('\\|', '|')).toBe(cell.text);
  expect(writeTable([['a', 'x|y'], ['1', 'two\nlines']], ['', 'left'])).toBe('| a | x\\|y |\n| --- | :--- |\n| 1 | two lines |');
  expect(changeTable(table, 'row', 0, 0)).toEqual({ text: '| a | b \\| c |\n| :---: | ---: |\n|  |  |\n| 1 |  |\n|  | 2 |', row: 1, column: 0 });
  expect(changeTable(table, 'no-column', 1, 1)?.text).toBe('| a |\n| :---: |\n| 1 |\n|  |');
  expect(changeTable({ rows: [[{ text: '', from: 0, to: 0 }]], align: [''] }, 'no-column', 0, 0)).toBeNull();
  expect(readTable('| a |\n| b |')).toBeNull();
});

test('a line with many quote marks does not freeze the app', () => {
  const start = performance.now();
  const line = `${'> '.repeat(200)}x`;
  expect(findToggles(Text.of([line])).list).toEqual([]);
  expect(findToggles(Text.of(['> > [!toggle]- Inside'])).list[0]).toMatchObject({ depth: 2, open: false, mark: 15 });
  expect(performance.now() - start).toBeLessThan(200);
});
