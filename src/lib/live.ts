/** Formatted view: the same text, with its signs hidden except where the cursor is. */
import { syntaxTree } from '@codemirror/language';
import { type EditorState, Facet, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { toggles } from './blocks';
import { tick } from './format';
import { t } from './i18n.svelte';
import { imageId, picture } from './images';
import { wikiTitle } from './markdown';
import { button, sign } from './signs';

class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() {
    const dot = document.createElement('span');
    dot.className = 'cm-bullet';
    dot.textContent = '•';
    return dot;
  }
}

class Rule extends WidgetType {
  eq() { return true; }
  toDOM() {
    const rule = document.createElement('span');
    rule.className = 'cm-rule';
    return rule;
  }
}

class Box extends WidgetType {
  constructor(readonly on: boolean) { super(); }
  eq(other: Box) { return other.on === this.on; }
  toDOM(view: EditorView) {
    const box = document.createElement('span');
    box.className = 'cm-box';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', String(this.on));
    box.onmousedown = (event) => {
      event.preventDefault();
      const change = view.state.readOnly ? null : tick(view.state, view.posAtDOM(box));
      if (change) view.dispatch({ ...change, userEvent: 'input' });
    };
    return box;
  }
  ignoreEvent() { return true; }
}

/** The note on screen: images belong to one. */
export const noteId = Facet.define<() => string, () => string>({ combine: (values) => values[0] ?? (() => '') });

class Picture extends WidgetType {
  constructor(readonly note: string, readonly id: string, readonly words: string) { super(); }
  eq(other: Picture) { return other.note === this.note && other.id === this.id && other.words === this.words; }
  toDOM(view: EditorView) {
    const image = document.createElement('img');
    image.className = 'cm-image';
    image.alt = this.words;
    image.draggable = false;
    image.onload = () => view.requestMeasure();
    picture(this.note, this.id).then((address) => (image.src = address), () => image.classList.add('cm-lost'));
    return image;
  }
}

/** Over the code: its language, and a button that copies it. */
class CodeHead extends WidgetType {
  constructor(readonly language: string) { super(); }
  eq(other: CodeHead) { return other.language === this.language; }
  toDOM(view: EditorView) {
    const head = document.createElement('span');
    head.className = 'cm-code-head';
    const name = document.createElement('button');
    name.type = 'button';
    name.textContent = this.language || t('codeBlock');
    name.title = t('codeLanguage');
    name.onmousedown = (event) => event.preventDefault();
    name.onclick = () => {
      if (view.state.readOnly) return;
      view.dispatch({ selection: { anchor: view.state.doc.lineAt(view.posAtDOM(head)).to } });
      view.focus();
    };
    const copy = button('copy', t('copyCode'), () => {
      for (let node: Node | null = syntaxTree(view.state).resolveInner(view.posAtDOM(head), 1); node; node = node.parent) {
        if (node.name !== 'FencedCode') continue;
        navigator.clipboard.writeText(node.getChildren('CodeText').map(({ from, to }) => view.state.sliceDoc(from, to)).join(''));
        copy.replaceChildren(sign('check'));
        setTimeout(() => copy.replaceChildren(sign('copy')), 1500);
      }
    });
    head.append(name, copy);
    return head;
  }
  ignoreEvent() { return true; }
}

type Node = ReturnType<ReturnType<typeof syntaxTree>['resolve']>;
const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new Bullet() });
const rule = Decoration.replace({ widget: new Rule() });
const boxes = [false, true].map((on) => Decoration.replace({ widget: new Box(on) }));
const inline = Decoration.mark({ class: 'cm-inline' });
/** The spaces that put a list inside another. */
const indent = Decoration.mark({ class: 'cm-indent' });
const row = (name: string) => Decoration.line({ class: name });
const rows: Record<string, Decoration> = {
  FencedCode: row('cm-fence'), CodeBlock: row('cm-fence'), Table: row('cm-table'),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].flatMap((n) => [[`ATXHeading${n}`, row(`cm-h${n}`)], [`SetextHeading${n}`, row(`cm-h${n}`)]])),
};

export interface Target { kind: 'link' | 'note' | 'tag'; to: string }

/** What a click with ⌘ opens. */
export function linkAt(state: EditorState, at: number): Target | null {
  const text = ({ from, to }: Node) => state.sliceDoc(from, to);
  for (let node: Node | null = syntaxTree(state).resolveInner(at, 0); node; node = node.parent) {
    if (node.name === 'Tag') return { kind: 'tag', to: text(node).slice(1) };
    if (node.name === 'Wiki') return { kind: 'note', to: wikiTitle(text(node)) };
    if (node.name === 'URL' && node.parent?.name !== 'Link') return { kind: 'link', to: text(node) };
    if (node.name === 'Link' || node.name === 'Autolink' || node.name === 'Image') {
      const url = node.getChild('URL');
      return url && !imageId(text(url)) ? { kind: 'link', to: text(url) } : null;
    }
  }
  return null;
}

export function decorate(state: EditorState, focused: boolean, visible: readonly { from: number; to: number }[]): Range<Decoration>[] {
  const found: Range<Decoration>[] = [];
  const near = (from: number, to: number) => focused && state.selection.ranges.some((range) => range.from <= to && range.to >= from);
  const nearLine = (at: number) => { const line = state.doc.lineAt(at); return near(line.from, line.to); };
  /** With the space that follows. */
  const spaced = (to: number) => (state.sliceDoc(to, to + 1) === ' ' ? to + 1 : to);
  const put = (what: Decoration, from: number, to: number) => { if (to > from) found.push(what.range(from, to)); };
  const mark = (name: string) => Decoration.mark({ class: name, attributes: { title: t('openLink') } });
  const [linked, tagged] = [mark('cm-link'), mark('cm-tag')];
  const depths = state.field(toggles, false)?.depths;

  /** Inside a list, the spaces before go too. */
  const edge = (at: number) => { const { from } = state.doc.lineAt(at); return state.sliceDoc(from, at).trim() ? at : from; };
  const quote = row('cm-quote');
  /** The lines with ``` show the language and nothing, except where the cursor is. */
  function fence(node: Node) {
    const [open, close] = node.getChildren('CodeMark');
    if (!open) return;
    const first = state.doc.lineAt(open.from);
    found.push(row('cm-fence-first').range(first.from));
    const info = node.getChild('CodeInfo');
    if (!nearLine(open.from)) found.push(Decoration.replace({ widget: new CodeHead(info ? state.sliceDoc(info.from, info.to) : '') }).range(edge(open.from), first.to));
    if (!close) return;
    found.push(row('cm-fence-last').range(state.doc.lineAt(close.from).from));
    if (nearLine(close.from)) return;
    found.push(row('cm-fence-end').range(state.doc.lineAt(close.from).from));
    put(hide, edge(close.from), close.to);
  }

  for (const { from, to } of visible) {
    syntaxTree(state).iterate({
      from, to,
      enter(node) {
        const { name } = node;
        const parent = node.node.parent;
        const line = rows[name];
        if (name === 'InlineCode') put(inline, node.from, node.to);
        if (name === 'ListMark') {
          const { from, text } = state.doc.lineAt(node.from);
          const before = text.slice(0, node.from - from);
          if (/^(?:\s{0,3}> ?)*\s+$/.test(before)) put(indent, from + before.trimEnd().length + (before.includes('>') ? 1 : 0), node.from);
        }
        if (line) {
          const last = Math.min(node.to, to);
          for (let at = state.doc.lineAt(Math.max(node.from, from)); ; at = state.doc.line(at.number + 1)) {
            found.push(line.range(at.from));
            if (at.to >= last || at.number === state.doc.lines) break;
          }
          if (name === 'FencedCode') fence(node.node);
        } else if (name === 'Blockquote' && parent?.name === 'Document') {
          for (let at = state.doc.lineAt(Math.max(node.from, from)); ; at = state.doc.line(at.number + 1)) {
            const marks = /^(?:\s{0,3}>)*/.exec(at.text)![0].split('>').length - 1;
            if (marks > (depths?.get(at.number) ?? 0)) found.push(quote.range(at.from));
            if (at.to >= Math.min(node.to, to) || at.number === state.doc.lines) break;
          }
        } else if (name === 'Wiki') {
          put(linked, node.from, node.to);
          if (!near(node.from, node.to)) {
            const bar = state.sliceDoc(node.from, node.to).indexOf('|');
            put(hide, node.from, node.from + (bar < 0 ? 2 : bar + 1));
            put(hide, node.to - 2, node.to);
          }
        } else if (name === 'Tag') {
          put(tagged, node.from, node.to);
        } else if (name === 'Image') {
          const url = node.node.getChild('URL');
          const id = url && imageId(state.sliceDoc(url.from, url.to));
          const [, close] = node.node.getChildren('LinkMark');
          if (id && close) found.push(Decoration.replace({ widget: new Picture(state.facet(noteId)(), id, state.sliceDoc(node.from + 2, close.from)), picture: true }).range(node.from, node.to));
        } else if (name === 'Link' || name === 'Autolink' || (name === 'URL' && parent?.name !== 'Link' && parent?.name !== 'Autolink' && parent?.name !== 'Image')) {
          if (name !== 'Link' || node.node.getChild('URL')) put(linked, node.from, node.to);
        } else if (name === 'HeaderMark') {
          if (parent?.name.startsWith('ATX') && !nearLine(node.from)) put(hide, node.from, node.from === parent.from ? spaced(node.to) : node.to);
        } else if (name === 'QuoteMark') {
          const line = state.doc.lineAt(node.from);
          const at = state.sliceDoc(line.from, node.to).split('>').length - 1;
          if (at > (depths?.get(line.number) ?? 0) && !nearLine(node.from)) put(hide, node.from, spaced(node.to));
        } else if (name === 'EmphasisMark' || name === 'StrikethroughMark' || (name === 'CodeMark' && parent?.name === 'InlineCode')) {
          if (parent && !near(parent.from, parent.to)) put(hide, node.from, node.to);
        } else if ((name === 'LinkMark' || name === 'URL' || name === 'LinkTitle') && parent?.name === 'Link') {
          // `[text](address)`: everything after the text goes at once, spaces too.
          if (name === 'LinkMark' && parent.getChild('URL') && !near(parent.from, parent.to)) {
            const [, close] = parent.getChildren('LinkMark');
            if (node.from === parent.from) put(hide, node.from, node.to);
            else if (close?.from === node.from) put(hide, node.from, parent.to);
          }
        } else if (name === 'ListMark' && parent?.parent?.name === 'BulletList') {
          const task = parent.getChild('Task')?.getChild('TaskMarker');
          if (task) {
            if (!near(node.from, task.to - 1)) put(boxes[Number(state.sliceDoc(task.from + 1, task.from + 2) !== ' ')]!, node.from, task.to);
          } else if (!near(node.from, node.to)) put(bullet, node.from, node.to);
        } else if (name === 'HorizontalRule' && !nearLine(node.from)) {
          put(rule, node.from, node.to);
        }
      },
    });
  }
  return found;
}

export const live = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.make(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
        this.decorations = this.make(update.view);
      }
    }
    make(view: EditorView) {
      return Decoration.set(decorate(view.state, view.hasFocus, view.visibleRanges), true);
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
    // An image is erased whole.
    provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.decorations.update({ filter: (_, __, one) => one.spec.picture }) ?? Decoration.none),
  },
);
