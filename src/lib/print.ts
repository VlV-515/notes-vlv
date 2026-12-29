/** Puts notes in a page that only the printer sees. */
import './print.css';
import { render } from './render';
import type { Note } from './types';

let page: HTMLElement | null = null;
const clear = () => {
  page?.remove();
  page = null;
};
// The window of macOS stops these until it closes.
for (const event of ['afterprint', 'pointerdown', 'keydown']) window.addEventListener(event, clear, true);

export async function printed(notes: Note[]) {
  clear();
  const made = document.createElement('div');
  made.className = 'printed';
  made.lang = document.documentElement.lang;
  for (const note of notes) {
    const article = document.createElement('article');
    made.append(article);
    await render(note.id, note.text, article);
  }
  page = made;
  document.body.append(made);
}
