import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import { expect, test } from 'vitest';
import { block, heading, link, tick, wrap } from './format';
import { decorate, linkAt } from './live';

/** `|` marks the selection. */
function state(marked: string) {
  const anchor = marked.indexOf('|');
  const head = marked.indexOf('|', anchor + 1);
  const doc = marked.replaceAll('|', '');
  const made = EditorState.create({ doc, selection: anchor < 0 ? undefined : { anchor, head: head < 0 ? anchor : head - 1 }, extensions: markdown({ base: markdownLanguage }) });
  ensureSyntaxTree(made, doc.length, 5000);
  return made;
}
function run(marked: string, make: (state: EditorState) => TransactionSpec) {
  const { state: after } = state(marked).update(make(state(marked)));
  const { from, to } = after.selection.main;
  const text = after.doc.toString();
  return from === to ? `${text.slice(0, from)}|${text.slice(from)}` : `${text.slice(0, from)}|${text.slice(from, to)}|${text.slice(to)}`;
}

test('bold and italic go and come back', () => {
  const bold = (text: string) => run(text, (s) => wrap(s, '**'));
  const italic = (text: string) => run(text, (s) => wrap(s, '*'));
  expect(bold('a |word| b')).toBe('a **|word|** b');
  expect(bold('a **|word|** b')).toBe('a |word| b');
  expect(bold('a |**word**| b')).toBe('a |word| b');
  expect(bold('a wo|rd b')).toBe('a **wo|rd** b');
  expect(italic('**|word|**')).toBe('***|word|***');
  expect(italic('***|word|***')).toBe('**|word|**');
  expect(italic('*|word|*')).toBe('|word|');
  expect(bold('|')).toBe('**|**');
});

test('headings go around', () => {
  expect(run('Title|', heading)).toBe('# Title|');
  expect(run('# Title|', heading)).toBe('## Title|');
  expect(run('### Title|', heading)).toBe('Title|');
});

test('lists change kind and go away', () => {
  expect(run('|one\n\ntwo|', (s) => block(s, 'numbers'))).toContain('1. ');
  expect(run('a|', (s) => block(s, 'tasks'))).toBe('- [ ] a|');
  expect(run('- [x] a|', (s) => block(s, 'bullets'))).toBe('- a|');
  expect(run('  - a|', (s) => block(s, 'bullets'))).toBe('  a|');
  expect(run('|', (s) => block(s, 'quote'))).toBe('> |');
  const all = state('|one\ntwo\nthree|');
  expect(all.update(block(all, 'numbers')).state.doc.toString()).toBe('1. one\n2. two\n3. three');
});

test('links keep the text or the address', () => {
  expect(run('see |this|', link)).toBe('see [this](|https://|)');
  expect(run('|https://example.com|', link)).toBe('[|](https://example.com)');
});

test('a box can be ticked, and only a box', () => {
  const at = (doc: string) => { const s = state(doc); const change = tick(s, 0); return change && s.update(change).state.doc.toString(); };
  expect([at('- [ ] a [ ]'), at('  1. [x] a'), at('> - [X] a'), at('a [ ]')]).toEqual(['- [x] a [ ]', '  1. [ ] a', '> - [ ] a', null]);
});

test('the signs are hidden except where the cursor is', () => {
  const hidden = (marked: string, focused = true) => {
    const s = state(marked);
    return decorate(s, focused, [{ from: 0, to: s.doc.length }]).filter((one) => one.to > one.from && !one.value.spec.class).map((one) => s.sliceDoc(one.from, one.to));
  };
  expect(hidden('# A\n\n**b** and `c`\n\n[d](https://example.com "t")|')).toEqual(['# ', '**', '**', '`', '`']);
  expect(hidden('[d](https://example.com "t")\n\n|')).toEqual(['[', '](https://example.com "t")']);
  expect(hidden('# |A')).toEqual([]);
  expect(hidden('# |A', false)).toEqual(['# ']);
  expect(hidden('- a\n- [x] b\n\n> c\n\n---\n\n|')).toEqual(['-', '- [x]', '> ', '---']);
  expect(hidden('```\n**a**\n```\n\n[x] [no link]\n|')).toEqual([]);
});

test('links are found where they are', () => {
  const text = 'a [b](https://example.com) https://example.org';
  expect([linkAt(state(text), 0), linkAt(state(text), 3), linkAt(state(text), 35)]).toEqual([null, 'https://example.com', 'https://example.org']);
});
