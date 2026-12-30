/** Parts that fold: `> [!toggle]+ Title`, and what they hide in the lines with `>` that follow. */
import type { Text } from '@codemirror/state';

export interface Toggle {
  /** Number of the line with the title. */
  line: number;
  depth: number;
  open: boolean;
  /** Where the title starts in its line. */
  mark: number;
  /** Last line of what it hides. The same as `line` when it is empty. */
  last: number;
}
export interface Toggles {
  list: Toggle[];
  /** How many toggles hold each line. */
  depths: Map<number, number>;
}

// The space goes in one place only: with two, a long line takes forever.
const HEAD = /^((?:\s{0,3}>)+ ?)\[!toggle\]([+-]) ?/;
const PREFIX = /^(?:\s{0,3}>)*/;
const count = (prefix: string) => prefix.split('>').length - 1;

export function findToggles(doc: Text): Toggles {
  const found: Toggles = { list: [], depths: new Map() };
  let open: Toggle[] = [];
  let fence = false;
  let number = 0;
  for (const text of doc.iterLines()) {
    number++;
    if (/^\s*(```|~~~)/.test(text)) fence = !fence;
    const quotes = count(PREFIX.exec(text)![0]);
    const head = fence ? null : HEAD.exec(text);
    const depth = head ? count(head[1]!) : 0;
    open = open.filter((toggle) => quotes >= toggle.depth && !(head && depth <= toggle.depth));
    for (const toggle of open) toggle.last = number;
    if (head) {
      const toggle = { line: number, depth, open: head[2] === '+', mark: head[0].length, last: number };
      found.list.push(toggle);
      open.push(toggle);
    }
    const holding = open.at(-1);
    if (holding) found.depths.set(number, holding.depth);
  }
  return found;
}

/** The length of the first `depth` quote marks of a line. */
export const quoted = (text: string, depth: number) => new RegExp(`^(?:\\s{0,3}> ?){0,${depth}}`).exec(text)![0].length;
