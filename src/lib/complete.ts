/** The lists that show while writing: `/` for blocks, `[[` for notes and `#` for tags. */
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { t } from './i18n.svelte';
import type { Tag, Title } from './types';
import { inCode } from './typing';

export type Command =
  | 'h1' | 'h2' | 'h3' | 'bullets' | 'numbers' | 'tasks' | 'toggle' | 'quote'
  | 'code' | 'table' | 'divider' | 'image' | 'note' | 'today';

/** The words that find each one, in both languages, and how it is written by hand. */
export const COMMANDS: { name: Command; words: string; hint: string }[] = [
  { name: 'h1', words: 'heading title titulo encabezado h1', hint: '#' },
  { name: 'h2', words: 'heading title titulo encabezado h2', hint: '##' },
  { name: 'h3', words: 'heading title titulo encabezado h3', hint: '###' },
  { name: 'tasks', words: 'todo task check checkbox tarea casilla pendiente lista', hint: '[]' },
  { name: 'bullets', words: 'bullet list lista vinetas puntos', hint: '*' },
  { name: 'numbers', words: 'number list lista numerada numeros', hint: '1.' },
  { name: 'toggle', words: 'toggle fold list lista desplegable plegar', hint: '>' },
  { name: 'quote', words: 'quote cita', hint: '"' },
  { name: 'code', words: 'code codigo bloque block', hint: '```' },
  { name: 'table', words: 'table tabla', hint: '| a | b |' },
  { name: 'divider', words: 'divider line rule linea separador division', hint: '---' },
  { name: 'image', words: 'image picture photo imagen foto', hint: '' },
  { name: 'note', words: 'link note enlace nota', hint: '[[' },
  { name: 'today', words: 'today date hoy fecha', hint: '' },
];

export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface Sources {
  run: (command: Command) => void;
  titles: (search: string) => Promise<Title[]>;
  tags: () => Tag[];
}
type Hinted = Completion & { hint?: string };

export function completions({ run, titles, tags }: Sources) {
  function commands(context: CompletionContext): CompletionResult | null {
    const found = context.matchBefore(/(?:^|[\s>])\/[\p{L}\d]*$/u);
    if (!found || inCode(context.state, context.pos)) return null;
    const from = found.from + found.text.indexOf('/');
    const search = fold(context.state.sliceDoc(from + 1, context.pos));
    const options = COMMANDS.filter(({ name, words }) => `${words} ${fold(t(`insert.${name}`))}`.split(' ').some((word) => word.startsWith(search)));
    const apply = (name: Command) => (view: EditorView, _: Completion, from: number, to: number) => {
      view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: 'input' });
      run(name);
    };
    return { from, filter: false, options: options.map(({ name, hint }): Hinted => ({ label: t(`insert.${name}`), hint, apply: apply(name) })) };
  }

  async function notes(context: CompletionContext): Promise<CompletionResult | null> {
    const found = context.matchBefore(/\[\[[^[\]\n|]*$/);
    if (!found || inCode(context.state, context.pos)) return null;
    const list = await titles(found.text.slice(2));
    const apply = (title: string) => (view: EditorView, _: Completion, from: number, to: number) => {
      const closed = view.state.sliceDoc(to, to + 2) === ']]';
      view.dispatch({ changes: { from, to, insert: title + (closed ? '' : ']]') }, selection: { anchor: from + title.length + 2 }, userEvent: 'input.complete' });
    };
    // These signs would end the link.
    const usable = list.filter(({ title }) => !/[[\]|]/.test(title));
    return { from: found.from + 2, filter: false, options: usable.map(({ id, title }) => ({ label: title, apply: apply(title), section: undefined, type: id })) };
  }

  function names(context: CompletionContext): CompletionResult | null {
    const found = context.matchBefore(/(?:^|[\s(])#[\p{L}\p{N}_/-]+$/u);
    if (!found || inCode(context.state, context.pos)) return null;
    const from = found.from + found.text.indexOf('#') + 1;
    const search = fold(context.state.sliceDoc(from, context.pos));
    const options = tags().filter((tag) => tag.id.startsWith(search) && tag.id !== search);
    return options.length ? { from, filter: false, options: options.map(({ name, count }): Hinted => ({ label: name, hint: String(count) })) } : null;
  }

  return autocompletion({
    override: [commands, notes, names],
    icons: false,
    interactionDelay: 0,
    addToOptions: [{
      position: 80,
      render: (one) => {
        const { hint } = one as Hinted;
        if (!hint) return null;
        const made = document.createElement('span');
        made.className = 'cm-hint';
        made.textContent = hint;
        return made;
      },
    }],
  });
}
