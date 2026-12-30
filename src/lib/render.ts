/** Markdown as a page, for printing and for the cells of a table. Text always goes in as text, never as HTML. */
import { Text } from '@codemirror/state';
import { highlightTree } from '@lezer/highlight';
import { codeColors } from './colors';
import { imageId, picture } from './images';
import { codeLanguage, parser, wikiWords } from './markdown';
import { readTable } from './table';
import { findToggles, quoted } from './toggles';

type Node = ReturnType<typeof parser.parse>['topNode'];

const MARKS = /Mark$|^(URL|LinkTitle|LinkLabel|CodeInfo|TaskMarker|HardBreak)$/;
const INLINE: Record<string, string> = { Emphasis: 'em', StrongEmphasis: 'strong', Strikethrough: 's', InlineCode: 'code' };

function make(name: string, into: Element | DocumentFragment, className = ''): HTMLElement {
  const made = document.createElement(name);
  if (className) made.className = className;
  into.append(made);
  return made;
}

class Page {
  /** What takes a moment: images and the languages of the code. */
  waiting: Promise<unknown>[] = [];
  constructor(readonly note: string | null) {}

  inline(node: Node, source: string, into: HTMLElement, from = node.from, to = node.to) {
    let at = from;
    const words = (to: number) => { if (to > at) into.append(source.slice(at, to).replace(/\n[ >]+/g, '\n')); };
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.from < from || child.to > to) continue;
      words(child.from);
      at = child.to;
      const { name } = child;
      const text = source.slice(child.from, child.to);
      if (MARKS.test(name)) {
        // The spaces after `#` and the like go with their mark.
        if (child.from === node.from) while (source[at] === ' ') at++;
        if (name === 'URL' && node.name !== 'Link' && node.name !== 'Image') this.link(text, text, into);
      } else if (INLINE[name]) this.inline(child, source, make(INLINE[name], into));
      else if (name === 'Wiki') make('span', into, 'wiki').textContent = wikiWords(text);
      else if (name === 'Tag') make('span', into, 'wiki').textContent = text;
      else if (name === 'Escape') into.append(text.slice(1));
      else if (name === 'Image') this.image(child, source, into);
      else if (name === 'Link' && child.getChild('URL')) {
        const url = child.getChild('URL')!;
        const link = this.link(source.slice(url.from, url.to), '', into);
        const [, close] = child.getChildren('LinkMark');
        this.inline(child, source, link, child.from + 1, close?.from);
      } else if (name === 'Autolink') this.link(text.slice(1, -1), text.slice(1, -1), into);
      else into.append(text);
    }
    words(to);
  }

  link(address: string, text: string, into: HTMLElement) {
    const link = make('a', into);
    // In the app a link would take the place of the window. The editor opens them in the browser.
    if (this.note && /^(https?:|mailto:)/i.test(address)) link.setAttribute('href', address);
    link.append(text);
    return link;
  }

  image(node: Node, source: string, into: HTMLElement) {
    const url = node.getChild('URL');
    const [, close] = node.getChildren('LinkMark');
    const words = source.slice(node.from + 2, close?.from ?? node.to);
    const id = url && imageId(source.slice(url.from, url.to));
    if (!id || !this.note) return void into.append(words);
    const image = make('img', into) as HTMLImageElement;
    image.alt = words;
    this.waiting.push(picture(this.note, id).then((address) => { image.src = address; return image.decode(); }).catch(() => image.replaceWith(words)));
  }

  code(text: string, info: string, into: HTMLElement) {
    const code = make('code', make('pre', into));
    code.textContent = text;
    const language = codeLanguage(info);
    if (!language) return;
    this.waiting.push(language.load().then(({ language }) => {
      const parts = document.createDocumentFragment();
      let at = 0;
      highlightTree(language.parser.parse(text), codeColors, (from, to, classes) => {
        parts.append(text.slice(at, from));
        make('span', parts, classes).textContent = text.slice(from, to);
        at = to;
      });
      parts.append(text.slice(at));
      code.replaceChildren(parts);
    }).catch(() => {}));
  }

  blocks(node: Node, source: string, into: HTMLElement) {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      const { name } = child;
      const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
      if (heading) {
        const made = make(`h${heading[1]}`, into);
        this.inline(child, source, made);
        made.normalize();
        if (made.lastChild instanceof globalThis.Text) made.lastChild.data = made.lastChild.data.trimEnd();
      } else if (name === 'Paragraph') this.inline(child, source, make('p', into));
      else if (name === 'Blockquote') this.blocks(child, source, make('blockquote', into));
      else if (name === 'BulletList') this.blocks(child, source, make('ul', into));
      else if (name === 'OrderedList') {
        const list = make('ol', into) as HTMLOListElement;
        list.start = parseInt(source.slice(child.from), 10) || 1;
        this.blocks(child, source, list);
      } else if (name === 'ListItem') this.blocks(child, source, make('li', into));
      else if (name === 'Task') {
        const marker = child.getChild('TaskMarker')!;
        into.classList.add('task');
        const done = source.slice(marker.from + 1, marker.to - 1) !== ' ';
        make('span', into, done ? 'box on' : 'box').textContent = done ? '✓' : '';
        this.inline(child, source, make('p', into));
      } else if (name === 'HorizontalRule') make('hr', into);
      else if (name === 'FencedCode' || name === 'CodeBlock') {
        const info = child.getChild('CodeInfo');
        const parts = child.getChildren('CodeText').map((part) => source.slice(part.from, part.to));
        this.code(parts.join(''), info ? source.slice(info.from, info.to) : '', into);
      } else if (name === 'Table') this.table(source.slice(child.from, child.to), into);
      else if (!MARKS.test(name)) make('p', into).textContent = source.slice(child.from, child.to);
    }
  }

  table(source: string, into: HTMLElement) {
    const table = readTable(source);
    if (!table) return void (make('p', into).textContent = source);
    const made = make('table', into);
    table.rows.forEach((cells, i) => {
      const row = make('tr', made);
      cells.forEach(({ text }, at) => {
        const cell = make(i ? 'td' : 'th', row);
        cell.style.textAlign = table.align[at] || 'left';
        this.line(text, cell);
      });
    });
  }

  line(text: string, into: HTMLElement) {
    const first = parser.parse(text).topNode.firstChild;
    if (first?.name === 'Paragraph' && !first.nextSibling) this.inline(first, text, into);
    else into.append(text);
  }

  /** Parts that fold are printed open. */
  text(source: string, into: HTMLElement) {
    const doc = Text.of(source.split('\n'));
    let from = 1;
    const upTo = (line: number) => {
      if (line >= from) {
        const part = doc.sliceString(doc.line(from).from, doc.line(line).to);
        this.blocks(parser.parse(part).topNode, part, into);
      }
    };
    for (const toggle of findToggles(doc).list) {
      if (toggle.depth > 1 || toggle.line < from) continue;
      upTo(toggle.line - 1);
      const made = make('div', into, 'toggle');
      this.line(doc.line(toggle.line).text.slice(toggle.mark), make('p', made, 'toggle-title'));
      const inside = Array.from({ length: toggle.last - toggle.line }, (_, i) => doc.line(toggle.line + 1 + i).text);
      this.text(inside.map((line) => line.slice(quoted(line, 1))).join('\n'), make('div', made));
      from = toggle.last + 1;
    }
    upTo(doc.lines);
  }
}

/** Puts a whole note in `into`, and waits for its images. */
export async function render(note: string, text: string, into: HTMLElement) {
  const page = new Page(note);
  page.text(text, into);
  await Promise.all(page.waiting);
}

/** One line, as in a cell. */
export function renderLine(text: string, into: HTMLElement) {
  into.replaceChildren();
  new Page(null).line(text, into);
}
