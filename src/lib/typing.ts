/** What the editor writes on its own while typing: shortcuts at the start of a line, and what Enter and Backspace do inside blocks. Each one returns the change, so it can be tested without a window. */
import { syntaxTree } from '@codemirror/language';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import { writeTable } from './table';
import { findToggles, quoted } from './toggles';

/** Quotes, spaces and at most one list mark: what a shortcut can come after. */
const START = /^((?:\s{0,3}> ?)*\s*)([-*+] |\d+[.)] )?/;
const NEW_TOGGLE = '> [!toggle]+ ';

export function inCode(state: EditorState, at: number): boolean {
  for (let node: ReturnType<ReturnType<typeof syntaxTree>['resolve']> | null = syntaxTree(state).resolveInner(at, -1); node; node = node.parent) {
    if (['FencedCode', 'CodeBlock', 'InlineCode'].includes(node.name)) return true;
  }
  return false;
}

const RULES: Record<string, string> = {
  '[]': '- [ ] ', '[ ]': '- [ ] ', '[x]': '- [x] ', '[X]': '- [x] ',
  '>': NEW_TOGGLE,
  '"': '> ', '“': '> ', '”': '> ',
  '*': '- ', '+': '- ',
};

/** After `text` was written at the cursor: `[]` and a space make a task, `>` a part that folds, and so on. */
export function shorten(state: EditorState, text: string): TransactionSpec | null {
  const { main } = state.selection;
  if (!main.empty || state.selection.ranges.length > 1) return null;
  const line = state.doc.lineAt(main.head);
  const before = line.text.slice(0, main.head - line.from);
  if (text === '-') {
    if (line.text !== '---' || inCode(state, main.head)) return null;
    // Right under a paragraph, `---` would make it a heading.
    const under = line.number > 1 && state.doc.line(line.number - 1).text.trim();
    const insert = `${under ? '\n' : ''}---\n`;
    return { changes: { from: line.from, to: line.to, insert }, selection: { anchor: line.from + insert.length } };
  }
  if (text !== ' ' || !before.endsWith(' ')) return null;
  const typed = before.slice(0, -1);
  // The sign itself can look like a quote or a list.
  for (const [sign, block] of Object.entries(RULES)) {
    if (!typed.endsWith(sign)) continue;
    const start = typed.slice(0, -sign.length);
    const [whole, space = '', mark = ''] = START.exec(start)!;
    if (whole !== start || (mark && !block.startsWith('- ['))) continue;
    if (inCode(state, line.from + typed.length)) return null;
    const from = line.from + space.length;
    return { changes: { from, to: main.head, insert: block }, selection: { anchor: from + block.length } };
  }
  return null;
}

/** Enter where Markdown alone would not do what one expects. */
export function enter(state: EditorState): TransactionSpec | null {
  const { main } = state.selection;
  if (!main.empty || state.selection.ranges.length > 1) return null;
  const at = main.head;
  const line = state.doc.lineAt(at);
  const { list, depths } = findToggles(state.doc);

  const toggle = list.find((one) => one.line === line.number);
  if (toggle) {
    const prefix = line.text.slice(0, quoted(line.text, toggle.depth - 1));
    if (line.length === toggle.mark && toggle.last === toggle.line) return { changes: { from: line.from + prefix.length, to: line.to }, selection: { anchor: line.from + prefix.length } };
    if (at < line.from + toggle.mark) return null;
    if (toggle.open) {
      const insert = `\n${prefix}> `;
      return { changes: { from: at, insert }, selection: { anchor: at + insert.length } };
    }
    // Folded, what follows is another one.
    const end = state.doc.line(toggle.last).to;
    const insert = `\n${prefix}${NEW_TOGGLE}`;
    const rest = state.sliceDoc(at, line.to);
    return { changes: [{ from: at, to: line.to }, { from: end, insert: insert + rest }], selection: { anchor: end - rest.length + insert.length } };
  }

  const depth = depths.get(line.number);
  if (depth && line.length === quoted(line.text, depth)) {
    // An empty line leaves the toggle. The one in between keeps it apart for other apps too.
    const prefix = line.text.slice(0, quoted(line.text, depth - 1));
    const insert = `${prefix.trimEnd()}\n${prefix}`;
    return { changes: { from: line.from, to: line.to, insert }, selection: { anchor: line.from + insert.length } };
  }

  if (at !== line.to) return null;
  const fence = /^((?:\s{0,3}> ?)*\s*(?:[-*+] )?)(`{3,}|~{3,})[^`]*$/.exec(line.text);
  if (fence) {
    const node = syntaxTree(state).resolveInner(line.from + fence[1]!.length, 1);
    const block = node.name === 'FencedCode' ? node : node.parent;
    if (block?.name !== 'FencedCode' || state.doc.lineAt(block.from).number !== line.number || block.getChildren('CodeMark').length > 1) return null;
    const prefix = fence[1]!.replace(/[-*+] $/, '  ');
    const insert = `\n${prefix}\n${prefix}${fence[2]}${line.to === state.doc.length ? '\n' : ''}`;
    return { changes: { from: at, insert }, selection: { anchor: at + 1 + prefix.length } };
  }
  if (/^\|.*[^\\]\|\s*$/.test(line.text) && !inCode(state, at)) {
    const node = syntaxTree(state).resolveInner(at, -1);
    if (node.name.startsWith('Table') || node.parent?.name.startsWith('Table')) return null;
    const head = line.text.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim());
    return table(state, line.from, line.to, head);
  }
  return null;
}

/** A table with an empty row, and a line after it. The cursor goes there, and the window moves it to the table. */
export function table(state: EditorState, from: number, to: number, head: string[]): TransactionSpec {
  const text = writeTable([head, head.map(() => '')], head.map(() => ''));
  const above = from > 0 && state.doc.lineAt(from - 1).text.trim() ? '\n' : '';
  const below = to === state.doc.length ? '\n\n' : state.doc.lineAt(to + 1).text.trim() ? '\n' : '';
  return { changes: { from, to, insert: above + text + below }, selection: { anchor: from + above.length + text.length + 1 } };
}

/** Backspace at the start of a title that folds: it becomes plain text, with what it had. */
export function backspace(state: EditorState): TransactionSpec | null {
  const { main } = state.selection;
  if (!main.empty) return null;
  const line = state.doc.lineAt(main.head);
  const toggle = findToggles(state.doc).list.find((one) => one.line === line.number);
  if (!toggle || main.head !== line.from + toggle.mark) return null;
  const changes = [{ from: line.from + quoted(line.text, toggle.depth - 1), to: main.head }];
  for (let n = toggle.line + 1; n <= toggle.last; n++) {
    const one = state.doc.line(n);
    changes.push({ from: one.from + quoted(one.text, toggle.depth - 1), to: one.from + quoted(one.text, toggle.depth) });
  }
  return { changes };
}

export type Block = 'table' | 'code' | 'toggle' | 'divider';

/** Puts a block in place of an empty line, or under one with text. */
export function insertBlock(state: EditorState, block: Block): TransactionSpec {
  // From inside of code, the block goes after it.
  let node: ReturnType<ReturnType<typeof syntaxTree>['resolve']> | null = syntaxTree(state).resolveInner(state.selection.main.head, -1);
  while (node && node.name !== 'FencedCode') node = node.parent;
  const line = state.doc.lineAt(node ? node.to : state.selection.main.head);
  const depth = findToggles(state.doc).depths.get(line.number) ?? 0;
  const prefix = block === 'table' ? '' : line.text.slice(0, quoted(line.text, depth));
  const empty = line.text.slice(prefix.length).trim() === '';
  const at = empty ? { from: line.from, to: line.to } : { from: line.to, to: line.to };
  if (block === 'table') {
    if (empty) return table(state, line.from, line.to, ['', '']);
    const made = table(state, line.to, line.to, ['', '']);
    const { from, insert } = made.changes as { from: number; insert: string };
    return { changes: { from, insert: `\n\n${insert.trimStart()}` }, selection: { anchor: from + insert.trimStart().trimEnd().length + 3 } };
  }
  const [head, tail] = { code: ['```\n' + prefix, `\n${prefix}\`\`\``], toggle: [NEW_TOGGLE, ''], divider: ['---\n' + prefix, ''] }[block] as [string, string];
  const start = (empty ? '' : block === 'divider' ? `\n${prefix.trimEnd()}\n` : '\n') + prefix + head;
  const end = tail + (block === 'code' && line.to === state.doc.length ? '\n' : '');
  return { changes: { ...at, insert: start + end }, selection: { anchor: at.from + start.length } };
}
