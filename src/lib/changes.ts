/** What changed from one version of a note to the next, for the list of the history. */
import { presentableDiff } from '@codemirror/merge';

export interface Change {
  /** Lines that have something new, and lines that lost something. */
  added: number;
  removed: number;
  /** The first words that came in or, if there are none, that went away. */
  words: string;
  gone: boolean;
}

const LONGEST = 80;

/** Without the signs of Markdown, as in the list of notes. */
const words = (text: string, from: number, to: number) =>
  text
    .slice(from, Math.min(to, from + 400))
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+](?: \[[ xX]\])?)\s+/gm, '')
    .replace(/\*\*|~~|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LONGEST);

function lines(text: string, parts: { from: number; to: number }[]): number {
  let count = 0;
  let last = -1;
  let line = 0;
  let at = 0;
  for (const { from, to } of parts) {
    if (to <= from) continue;
    const upTo = (end: number) => { for (; at < end; at++) if (text[at] === '\n') line++; };
    upTo(from);
    // A line break at the edge belongs to the line that it makes, not to the one beside it.
    let first = line;
    if (text[from] === '\n' && to - from > 1) first++;
    upTo(text[to - 1] === '\n' ? to - 1 : to);
    const start = Math.max(first, last + 1);
    if (line >= start) count += line - start + 1;
    last = Math.max(last, line);
  }
  return count;
}

export function change(before: string, after: string): Change {
  const parts = presentableDiff(before, after, { scanLimit: 500 });
  const first = (text: string, all: { from: number; to: number }[]) => all.map(({ from, to }) => words(text, from, to)).find(Boolean) ?? '';
  const came = parts.map(({ fromB, toB }) => ({ from: fromB, to: toB }));
  const went = parts.map(({ fromA, toA }) => ({ from: fromA, to: toA }));
  const added = first(after, came);
  return { added: lines(after, came), removed: lines(before, went), words: added || first(before, went), gone: !added };
}
