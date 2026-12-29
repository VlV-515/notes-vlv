/** The text of the open note. Each note keeps its own undo steps while the app is open. */
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, type TransactionSpec } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { block, heading, link, wrap } from './format';
import { linkAt, live } from './live';

const colors = HighlightStyle.define([
  { tag: tags.heading, color: 'var(--strong)', fontWeight: '700' },
  { tag: tags.strong, color: 'var(--strong)', fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.92em' },
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.labelName], color: 'var(--accent-ink)', fontWeight: '400' },
  { tag: tags.url, color: 'var(--accent-ink)' },
]);

export const formats = {
  heading: heading,
  bold: (state: EditorState) => wrap(state, '**'),
  italic: (state: EditorState) => wrap(state, '*'),
  bullets: (state: EditorState) => block(state, 'bullets'),
  numbers: (state: EditorState) => block(state, 'numbers'),
  tasks: (state: EditorState) => block(state, 'tasks'),
  quote: (state: EditorState) => block(state, 'quote'),
  link: link,
};
export type Format = keyof typeof formats;

const apply = (make: (state: EditorState) => TransactionSpec) => (view: EditorView) => {
  if (view.state.readOnly) return false;
  view.dispatch(view.state.update(make(view.state), { userEvent: 'input', scrollIntoView: true }));
  return true;
};

interface Options {
  parent: HTMLElement;
  onwrite: (id: string, text: string) => void;
  onlink: (address: string) => void;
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
    this.#view = new EditorView({ parent: options.parent, state: this.#make('') });
  }

  #make(text: string) {
    return EditorState.create({
      doc: text,
      extensions: [
        history({ minDepth: 500 }),
        keymap.of([
          { key: 'Mod-b', run: apply(formats.bold) },
          { key: 'Mod-i', run: apply(formats.italic) },
          { key: 'Mod-k', run: apply(formats.link) },
          { key: 'Mod-Shift-l', run: apply(formats.tasks) },
          ...historyKeymap, ...defaultKeymap, indentWithTab,
        ]),
        markdown({ base: markdownLanguage, completeHTMLTags: false }),
        syntaxHighlighting(colors),
        EditorView.lineWrapping,
        this.#look.of(this.#extensions()),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && this.#id) this.#options.onwrite(this.#id, update.state.doc.toString());
        }),
        EditorView.domEventHandlers({
          mousedown: (event, view) => {
            if (event.button !== 0 || !(event.metaKey || view.state.readOnly)) return false;
            const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
            const address = at === null ? null : linkAt(view.state, at);
            if (!address) return false;
            event.preventDefault();
            this.#options.onlink(address);
            return true;
          },
        }),
      ],
    });
  }

  #extensions() {
    const { code, readOnly, label, empty } = this.#now;
    return [
      code ? EditorView.editorAttributes.of({ class: 'cm-code' }) : live,
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      placeholder(empty),
      EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: code ? 'false' : 'true', autocorrect: 'off' }),
    ];
  }

  look(look: Look) {
    this.#now = look;
    this.#view.dispatch({ effects: this.#look.reconfigure(this.#extensions()) });
  }

  open(id: string | null, text: string) {
    if (id === this.#id) return;
    if (this.#id) this.#states.set(this.#id, this.#view.state);
    const kept = id ? this.#states.get(id) : undefined;
    this.#id = null;
    this.#view.setState(kept?.doc.toString() === text ? kept : this.#make(text));
    this.look(this.#now);
    this.#id = id;
    this.#view.scrollDOM.scrollTop = 0;
  }

  forget(ids: string[]) {
    for (const id of ids) this.#states.delete(id);
    if (this.#id && ids.includes(this.#id)) this.#id = null;
  }

  format(name: Format) {
    apply(formats[name])(this.#view);
    this.#view.focus();
  }
  undo = () => undo(this.#view);
  redo = () => redo(this.#view);
  focus = () => this.#view.focus();
  destroy = () => this.#view.destroy();
}
