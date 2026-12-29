/** Formatted view: the same text, with its signs hidden except where the cursor is. */
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { tick } from './format';
import { t } from './i18n.svelte';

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

const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new Bullet() });
const rule = Decoration.replace({ widget: new Rule() });
const boxes = [false, true].map((on) => Decoration.replace({ widget: new Box(on) }));
const row = (name: string) => Decoration.line({ class: name });
const rows: Record<string, Decoration> = {
  Blockquote: row('cm-quote'), FencedCode: row('cm-fence'), Table: row('cm-table'),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].flatMap((n) => [[`ATXHeading${n}`, row(`cm-h${n}`)], [`SetextHeading${n}`, row(`cm-h${n}`)]])),
};

/** The address of a link, if there is one at `at`. */
export function linkAt(state: EditorState, at: number): string | null {
  for (let node = syntaxTree(state).resolveInner(at, 0) as ReturnType<ReturnType<typeof syntaxTree>['resolve']> | null; node; node = node.parent) {
    if (node.name === 'URL' && node.parent?.name !== 'Link') return state.sliceDoc(node.from, node.to);
    if (node.name === 'Link' || node.name === 'Autolink') {
      const url = node.getChild('URL');
      return url && state.sliceDoc(url.from, url.to);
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
  const linked = Decoration.mark({ class: 'cm-link', attributes: { title: t('openLink') } });

  for (const { from, to } of visible) {
    syntaxTree(state).iterate({
      from, to,
      enter(node) {
        const { name } = node;
        const parent = node.node.parent;
        const line = rows[name];
        if (line) {
          const last = Math.min(node.to, to);
          for (let at = state.doc.lineAt(Math.max(node.from, from)); ; at = state.doc.line(at.number + 1)) {
            found.push(line.range(at.from));
            if (at.to >= last || at.number === state.doc.lines) break;
          }
        } else if (name === 'Link' || name === 'Autolink' || (name === 'URL' && parent?.name !== 'Link' && parent?.name !== 'Autolink' && parent?.name !== 'Image')) {
          if (name !== 'Link' || node.node.getChild('URL')) put(linked, node.from, node.to);
        } else if (name === 'HeaderMark') {
          if (parent?.name.startsWith('ATX') && !nearLine(node.from)) put(hide, node.from, node.from === parent.from ? spaced(node.to) : node.to);
        } else if (name === 'QuoteMark') {
          if (!nearLine(node.from)) put(hide, node.from, spaced(node.to));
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
  { decorations: (plugin) => plugin.decorations },
);
