/** The Markdown of the app: that of GitHub, plus `[[links]]` between notes and `#tags`. Rust finds the same ones, in `text.rs`. */
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import type { MarkdownParser } from '@lezer/markdown';

type Extensions = NonNullable<NonNullable<Parameters<typeof markdown>[0]>['extensions']>;

const WIKI = /^\[\[([^[\]\n|]*[^[\]\n|\s][^[\]\n|]*)(\|[^[\]\n]*)?\]\]/;
const TAG = /^#[\p{L}\p{N}_/-]+/u;

export const extensions: Extensions = {
  defineNodes: ['Wiki', 'WikiMark', 'Tag'],
  parseInline: [
    {
      name: 'Wiki',
      before: 'Link',
      parse(cx, next, at) {
        const found = next === 91 ? WIKI.exec(cx.slice(at, cx.end)) : null;
        if (!found) return -1;
        const to = at + found[0].length;
        return cx.addElement(cx.elt('Wiki', at, to, [cx.elt('WikiMark', at, at + 2), cx.elt('WikiMark', to - 2, to)]));
      },
    },
    {
      name: 'Tag',
      parse(cx, next, at) {
        if (next !== 35 || (at > cx.offset && !/[\s(]/.test(cx.slice(at - 1, at)))) return -1;
        const name = TAG.exec(cx.slice(at, cx.end))?.[0].replace(/[-/]+$/, '') ?? '';
        if (!/\p{L}/u.test(name) || name.length > 61) return -1;
        return cx.addElement(cx.elt('Tag', at, at + name.length));
      },
    },
  ],
};

export const parser = (markdownLanguage.parser as MarkdownParser).configure(extensions);
/** By name, or by how its files end: `python` or `py`. */
export function codeLanguage(info: string): LanguageDescription | null {
  const name = /^[^\s{]*/.exec(info)![0];
  return name ? (LanguageDescription.matchLanguageName(languages, name, false) ?? LanguageDescription.matchFilename(languages, `a.${name}`)) : null;
}
export const support = () => markdown({ base: markdownLanguage, codeLanguages: codeLanguage, completeHTMLTags: false, extensions });

/** The title that `[[title|words]]` opens. */
export const wikiTitle = (source: string) => source.slice(2, -2).split('|')[0]!.trim();
export const wikiWords = (source: string) => source.slice(2, -2).split('|').at(-1)!.trim();
