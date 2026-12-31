/** The text of the open note. Each note keeps its own undo steps, also after quitting the app. */
import { completionStatus } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab, isolateHistory, redo, undo } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { MergeView, presentableDiff } from '@codemirror/merge';
import { Compartment, EditorState, type Extension, Prec, type Transaction, type TransactionSpec } from '@codemirror/state';
import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { Decoration, EditorView, keymap, placeholder, WidgetType } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { blocks, enterTable, flip, intoTable, toggles } from './blocks';
import { codeColors } from './colors';
import { type Command, completions } from './complete';
import './editor.css';
import { block, heading, headingOf, link, tick, wrap } from './format';
import { language } from './i18n.svelte';
import { linkAt, live, noteId, type Target } from './live';
import { support } from './markdown';
import type { Tag, Title } from './types';
import { backspace, type Block, enter, inCode, insertBlock, shorten } from './typing';

/** Enter on an empty item leaves the list the first time. */
const newLine = insertNewlineContinueMarkupCommand({ nonTightLists: false });
const colors = HighlightStyle.define([
  { tag: tags.heading, color: 'var(--strong)', fontWeight: '700' },
  { tag: tags.strong, color: 'var(--strong)', fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.92em' },
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.labelName], color: 'var(--accent-ink)', fontWeight: '400' },
  { tag: tags.url, color: 'var(--accent-ink)' },
]);
const reading: Extension = [support(), syntaxHighlighting(colors), syntaxHighlighting(codeColors), EditorView.lineWrapping, EditorView.editorAttributes.of({ class: 'cm-note' })];

const formats = {
  heading,
  bold: (state: EditorState) => wrap(state, '**'),
  italic: (state: EditorState) => wrap(state, '*'),
  bullets: (state: EditorState) => block(state, 'bullets'),
  numbers: (state: EditorState) => block(state, 'numbers'),
  tasks: (state: EditorState) => block(state, 'tasks'),
  quote: (state: EditorState) => block(state, 'quote'),
  link,
};
export type Format = keyof typeof formats;

/** Does nothing when `make` has nothing to change, and lets the next key binding try. */
const apply = (make: (state: EditorState) => TransactionSpec | null) => (view: EditorView) => {
  const change = view.state.readOnly ? null : make(view.state);
  if (!change) return false;
  view.dispatch(view.state.update(change, { userEvent: 'input', scrollIntoView: true }));
  return true;
};

const picturesOf = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));

interface Options {
  parent: HTMLElement;
  onwrite: (id: string, text: string) => void;
  onopen: (target: Target) => void;
  /** Keeps an image and returns its id, or nothing if it could not. */
  onimage: (note: string, file: File) => Promise<string | null>;
  /** The image button of the `/` menu. */
  onpick: () => void;
  titles: (search: string) => Promise<Title[]>;
  tags: () => Tag[];
  /** The note that has the images, when it is not the one that is open. */
  imagesOf?: () => string;
}
interface Look { code: boolean; readOnly: boolean; label: string; empty: string }

export class NoteEditor {
  #view: EditorView;
  #id: string | null = null;
  #states = new Map<string, EditorState>();
  #look = new Compartment();
  #now: Look;
  #options: Options;

  constructor(options: Options, look: Look) {
    this.#options = options;
    this.#now = look;
    this.#view = new EditorView({ parent: options.parent, state: this.#make('', '') });
  }

  #make(id: string, text: string, steps: string | null = null): EditorState {
    const extensions = [
      history({ minDepth: 500 }),
      noteId.of(this.#options.imagesOf ?? (() => id)),
      Prec.highest(keymap.of([
        { key: 'Enter', run: (view) => this.#enter(view) },
        { key: 'Enter', run: (view) => !completionStatus(view.state) && newLine(view) },
        { key: 'Backspace', run: (view) => !this.#now.code && apply(backspace)(view) },
        { key: 'ArrowDown', run: (view) => !this.#now.code && !completionStatus(view.state) && (intoTable(view, 1) || out(view)) },
        { key: 'ArrowUp', run: (view) => !this.#now.code && !completionStatus(view.state) && intoTable(view, -1) },
        { key: 'Mod-Enter', run: (view) => flip(view, view.state.selection.main.head) || apply(tickLine)(view) },
      ])),
      keymap.of([
        { key: 'Mod-b', run: apply(formats.bold) },
        { key: 'Mod-i', run: apply(formats.italic) },
        { key: 'Mod-k', run: apply(formats.link) },
        { key: 'Mod-Shift-l', run: apply(formats.tasks) },
        ...[1, 2, 3].map((level) => ({ key: `Mod-Alt-${level}`, run: apply((state) => headingOf(state, level)) })),
        ...historyKeymap, ...defaultKeymap, indentWithTab,
      ]),
      reading,
      toggles,
      this.#look.of(this.#extensions()),
      completions({ run: (command) => this.insert(command), titles: this.#options.titles, tags: this.#options.tags }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && this.#id) this.#options.onwrite(this.#id, update.state.doc.toString());
      }),
      EditorView.inputHandler.of((view, from, to, text, insert) => this.#type(view, from, to, text, insert)),
      EditorView.domEventHandlers({
        mousedown: (event, view) => {
          if (event.button !== 0 || !(event.metaKey || view.state.readOnly)) return false;
          const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
          const target = at === null ? null : linkAt(view.state, at);
          if (!target) return false;
          event.preventDefault();
          this.#options.onopen(target);
          return true;
        },
        paste: (event) => {
          const files = picturesOf(event.clipboardData);
          // What a page copies next to its text is not a picture.
          if (!files.length || event.clipboardData?.getData('text/plain')) return false;
          event.preventDefault();
          this.addPictures(files);
          return true;
        },
        drop: (event, view) => {
          const files = picturesOf(event.dataTransfer);
          if (!files.length) return false;
          event.preventDefault();
          const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
          if (at !== null) view.dispatch({ selection: { anchor: at } });
          this.addPictures(files);
          return true;
        },
      }),
    ];
    if (steps) {
      try {
        return EditorState.fromJSON({ ...JSON.parse(steps), doc: text }, { extensions }, { history: historyField });
      } catch {
        // Written by another version of the editor: the note opens without them.
      }
    }
    return EditorState.create({ doc: text, extensions });
  }

  /** The undo steps of a note, to keep them with its text. */
  steps(id: string): string | null {
    const state = id === this.#id ? this.#view.state : this.#states.get(id);
    if (!state) return null;
    const { selection, history } = state.toJSON({ history: historyField });
    return JSON.stringify({ selection, history });
  }

  #extensions() {
    const { code, readOnly, label, empty } = this.#now;
    return [
      code ? EditorView.editorAttributes.of({ class: 'cm-code' }) : [live, blocks()],
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      placeholder(empty),
      EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: code ? 'false' : 'true', autocorrect: 'off' }),
    ];
  }

  /** `[]` and a space become a box, and so on. First goes what was typed, so undo comes back to it. */
  #type(view: EditorView, from: number, to: number, text: string, insert: () => Transaction): boolean {
    if (this.#now.code || view.state.readOnly || view.composing || from !== to) return false;
    const line = view.state.doc.lineAt(from);
    if (text !== ' ' && !(text === '-' && line.text === '--')) return false;
    if (text === ' ' && line.text.slice(0, from - line.from).trim() === '') return false;
    const first = insert();
    const change = shorten(first.state, text);
    if (!change) return false;
    view.dispatch(first);
    view.dispatch({ ...change, userEvent: 'input', annotations: isolateHistory.of('full'), scrollIntoView: true });
    return true;
  }

  #enter(view: EditorView): boolean {
    if (this.#now.code || completionStatus(view.state) === 'active') return false;
    const change = view.state.readOnly ? null : enter(view.state);
    if (!change) return false;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const made = line.text.startsWith('|');
    view.dispatch({ ...change, userEvent: 'input', scrollIntoView: true });
    if (made) this.#intoNewTable(1);
    return true;
  }

  /** The cursor was left in the line after the table. */
  #intoNewTable(row: number) {
    const view = this.#view;
    const { doc, selection } = view.state;
    let line = doc.lineAt(selection.main.head).number - 1;
    while (line > 1 && doc.line(line - 1).text.startsWith('|')) line--;
    enterTable(view, doc.line(line).from, row, 0);
  }

  look(look: Look) {
    this.#now = look;
    this.#view.dispatch({ effects: this.#look.reconfigure(this.#extensions()) });
  }

  open(id: string | null, text: string, steps: string | null = null) {
    if (id === this.#id) return;
    if (this.#id) this.#states.set(this.#id, this.#view.state);
    const kept = id ? this.#states.get(id) : undefined;
    this.#id = null;
    this.#view.setState(kept?.doc.toString() === text ? kept : this.#make(id ?? '', text, steps));
    this.look(this.#now);
    this.#id = id;
    this.#view.scrollDOM.scrollTop = 0;
  }

  forget(ids: string[]) {
    for (const id of ids) this.#states.delete(id);
    if (this.#id && ids.includes(this.#id)) {
      this.#id = null;
      this.#view.setState(this.#make('', ''));
    }
  }

  /** Puts another text in the open note, as one step that can be undone. */
  replace(text: string) {
    const { doc } = this.#view.state;
    this.#view.dispatch({ changes: { from: 0, to: doc.length, insert: text }, selection: { anchor: 0 }, annotations: isolateHistory.of('full'), userEvent: 'input' });
  }

  format(name: Format) {
    apply(formats[name])(this.#view);
    this.#view.focus();
  }

  /** What the `/` menu and the insert button offer. */
  insert(command: Command) {
    const view = this.#view;
    const level = { h1: 1, h2: 2, h3: 3 }[command as string];
    if (level) apply((state) => headingOf(state, level))(view);
    else if (command === 'image') this.#options.onpick();
    else if (command === 'note') view.dispatch(view.state.replaceSelection('[['), { userEvent: 'input.type' });
    else if (command === 'today') {
      const date = new Date().toLocaleDateString(language.current === 'es' ? 'es-MX' : 'en-US', { dateStyle: 'long' });
      view.dispatch(view.state.replaceSelection(date), { userEvent: 'input' });
    } else if (command in formats) apply(formats[command as Format])(view);
    else {
      apply((state) => insertBlock(state, command as Block))(view);
      if (command === 'table' && !this.#now.code) return this.#intoNewTable(0);
    }
    if (command !== 'image') view.focus();
  }

  async addPictures(files: File[]) {
    const id = this.#id;
    if (!id || this.#view.state.readOnly) return;
    for (const file of files) {
      const made = await this.#options.onimage(id, file);
      // Another note may be open by now.
      if (!made || id !== this.#id) continue;
      const { state } = this.#view;
      const line = state.doc.lineAt(state.selection.main.head);
      const words = file.name.replace(/\.\w+$/, '').replace(/[[\]\\]/g, '');
      const at = line.text.trim() ? line.to : line.from;
      const insert = `${line.text.trim() ? '\n\n' : ''}![${words}](image:${made})\n`;
      this.#view.dispatch({ changes: { from: at, to: line.to, insert }, selection: { anchor: at + insert.length }, userEvent: 'input', scrollIntoView: true });
    }
    this.focus();
  }

  undo = () => undo(this.#view);
  redo = () => redo(this.#view);
  focus = () => this.#view.focus();
  destroy = () => this.#view.destroy();
}

/** Down from the last line, when it is inside of a block, makes one to go on writing. */
function out(view: EditorView): boolean {
  const { state } = view;
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (state.readOnly || line.number < state.doc.lines || !(inCode(state, line.to) || state.field(toggles).depths.has(line.number) || /^\s*(```|~~~)/.test(line.text))) return false;
  view.dispatch({ changes: { from: line.to, insert: '\n' }, selection: { anchor: line.to + 1 }, userEvent: 'input', scrollIntoView: true });
  return true;
}

function tickLine(state: EditorState): TransactionSpec | null {
  return tick(state, state.selection.main.head);
}

// History

class Gone extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(other: Gone) { return other.text === this.text; }
  toDOM() {
    const gone = document.createElement('del');
    gone.className = 'cm-gone';
    gone.textContent = this.text;
    return gone;
  }
}

/** A text that cannot be changed. */
const still = (id: string, label: string): Extension => [
  reading, noteId.of(() => id), live, blocks(false), EditorState.readOnly.of(true), EditorView.editable.of(false),
  EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0' }),
];

/** Two versions side by side, with the same lines at the same height. Returns how to take them away. */
export function sideBySide(parent: HTMLElement, id: string, before: string, after: string, labels: [string, string]): () => void {
  const view = new MergeView({
    parent,
    a: { doc: before, extensions: still(id, labels[0]) },
    b: { doc: after, extensions: still(id, labels[1]) },
  });
  const [first] = view.chunks;
  if (first) view.b.dispatch({ effects: EditorView.scrollIntoView(Math.min(first.fromB, view.b.state.doc.length), { y: 'center' }) });
  return () => view.destroy();
}

/** Shows what a note said, with what would come back and what would go. Returns how to take it away. */
export function compare(parent: HTMLElement, id: string, old: string, now: string, label: string): () => void {
  const parts = presentableDiff(old, now).flatMap(({ fromA, toA, fromB, toB }) => [
    ...(toB > fromB ? [Decoration.widget({ widget: new Gone(now.slice(fromB, toB)), side: -1 }).range(fromA)] : []),
    ...(toA > fromA ? [Decoration.mark({ tagName: 'ins', class: 'cm-back' }).range(fromA, toA)] : []),
  ]);
  const extensions = [still(id, label), EditorView.decorations.of(Decoration.set(parts, true))];
  // The first change comes into view: in a long note it may be far down.
  const scrollTo = parts[0] && EditorView.scrollIntoView(parts[0].from, { y: 'center' });
  const view = new EditorView({ parent, scrollTo, state: EditorState.create({ doc: old, extensions }) });
  return () => view.destroy();
}
