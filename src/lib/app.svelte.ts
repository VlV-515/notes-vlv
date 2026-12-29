/** What is on screen and what can be done. Components call this; they do not call Rust on their own. */
import { api, asError } from './api';
import { language, t } from './i18n.svelte';
import type { AppError, Folder, Note, Page, Place, Row, Settings, Sort, Theme, View } from './types';

/** How long after the last key a note is saved. */
const SAVE_AFTER = 250;
const TOAST = 6000;

export interface Question { title: string; text: string; action: string; run: () => unknown }
export type Dialog =
  | { kind: 'folder'; folder: Folder | null; parent: string | null; then?: (id: string) => unknown }
  | { kind: 'settings'; tab: 'general' | 'about' }
  | { kind: 'ask'; question: Question };

class App {
  settings = $state<Settings>({ language: 'en', theme: 'system', sort: 'edited' });
  view = $state.raw<View | null>(null);
  note = $state.raw<Note | null>(null);
  search = $state('');
  /** Several notes chosen at once. */
  chosen = $state<string[]>([]);
  /** The list shows boxes to choose. */
  choosing = $state(false);
  /** Markdown as it is written, without format. */
  code = $state(false);
  dialog = $state.raw<Dialog | null>(null);
  toast = $state.raw<{ text: string; undo?: () => unknown } | null>(null);
  error = $state.raw<AppError | null>(null);
  /** The notes could not be opened. */
  broken = $state.raw<AppError | null>(null);

  place = $derived<Place>(this.view?.place ?? { kind: 'all' });
  rows = $derived<Row[]>(this.view?.notes ?? []);
  many = $derived(this.choosing || this.chosen.length > 1);
  /** Notes can be dragged. */
  byHand = $derived(this.view?.sort === 'custom' && this.place.kind !== 'deleted' && !this.search.trim());

  /** Forgets the undo steps of notes that are gone. Set by the editor. */
  forget: (ids: string[]) => void = () => {};
  /** Puts the cursor in the note. Set by the editor. */
  focusNote: () => void = () => {};

  #unsaved = new Map<string, string>();
  #saving: Promise<void> = Promise.resolve();
  #timer = 0;
  #asked = 0;
  #opened = 0;
  #toastTimer = 0;

  async start() {
    try {
      this.settings = await api.settings();
      this.#show();
      this.view = await api.view({ kind: 'all' }, '');
      this.broken = null;
      const first = this.rows[0];
      if (first) this.note = await api.note(first.id);
    } catch (error) {
      this.broken = asError(error);
    }
  }

  /** Theme and language of the page. */
  #show() {
    language.current = this.settings.language;
    document.documentElement.lang = this.settings.language;
    const { theme } = this.settings;
    const system = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme === 'system' ? system : theme;
  }
  systemThemeChanged = () => this.#show();

  async set(change: Partial<Settings>) {
    const before = this.settings;
    this.settings = { ...before, ...change };
    this.#show();
    try {
      await api.saveSettings($state.snapshot(this.settings));
      if (change.sort) await this.refresh();
    } catch (error) {
      this.settings = before;
      this.#show();
      this.error = asError(error);
    }
  }
  setTheme = (theme: Theme) => this.set({ theme });

  // Saving

  write(id: string, text: string) {
    this.#unsaved.set(id, text);
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => this.flush(), SAVE_AFTER);
  }

  /** Saves what was written. If it fails, the text stays here and the notice offers to try again. */
  flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#saving = this.#saving.then(async () => {
      if (!this.#unsaved.size) return;
      try {
        for (const [id, text] of [...this.#unsaved]) {
          await api.saveNote(id, text);
          // Something else may have been written in the meantime.
          if (this.#unsaved.get(id) === text) this.#unsaved.delete(id);
        }
        if (this.error?.code === 'store') this.error = null;
        await this.refresh();
      } catch (error) {
        this.error = asError(error);
      }
    });
    return this.#saving;
  }
  get unsaved() {
    return this.#unsaved.size > 0;
  }

  async quit() {
    await this.flush();
    if (this.unsaved) return;
    await api.quit();
  }

  // Reading

  async refresh(place: Place = this.place) {
    const asked = ++this.#asked;
    const view = await api.view(place, this.search);
    if (asked !== this.#asked) return;
    this.view = view;
    const seen = new Set(view.notes.map((note) => note.id));
    this.chosen = this.chosen.filter((id) => seen.has(id));
    const row = view.notes.find((note) => note.id === this.note?.id);
    if (row && this.note) this.note = { ...row, text: this.note.text };
  }

  async look(search: string) {
    this.search = search;
    await this.#do(() => this.refresh());
  }

  async go(place: Place) {
    this.stopChoosing();
    this.search = '';
    await this.#do(async () => {
      await this.#leave();
      await this.refresh(place);
      await this.open(this.rows[0]?.id ?? null);
    });
  }

  async open(id: string | null) {
    if (id && id === this.note?.id) return;
    const opened = ++this.#opened;
    await this.#do(async () => {
      if (await this.#leave()) await this.refresh();
      const note = id ? await api.note(id) : null;
      if (opened === this.#opened) this.note = note;
    });
  }

  /** Saves the open note, or removes it if it is new and nothing was written. */
  async #leave(): Promise<boolean> {
    await this.flush();
    const { note } = this;
    if (!note || note.title || note.preview || note.edited !== note.created || note.deleted || this.#unsaved.has(note.id)) return false;
    const gone = await api.discardEmpty(note.id);
    if (gone) this.#gone([note.id]);
    return gone;
  }

  #gone(ids: string[]) {
    this.forget(ids);
    if (this.note && ids.includes(this.note.id)) this.note = null;
  }

  // Choosing several

  toggle(id: string) {
    if (!this.chosen.length && !this.choosing && this.note && this.note.id !== id && this.rows.some((row) => row.id === this.note?.id)) this.chosen = [this.note.id];
    this.chosen = this.chosen.includes(id) ? this.chosen.filter((one) => one !== id) : [...this.chosen, id];
  }
  chooseUntil(id: string) {
    const ids = this.rows.map((row) => row.id);
    const from = ids.indexOf(this.chosen.at(-1) ?? this.note?.id ?? id);
    const to = ids.indexOf(id);
    const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    this.chosen = [...new Set([...this.chosen, ...range])];
  }
  chooseAll() {
    this.chosen = this.chosen.length === this.rows.length ? [] : this.rows.map((row) => row.id);
  }
  stopChoosing() {
    this.choosing = false;
    this.chosen = [];
  }

  // Notes

  async create() {
    this.stopChoosing();
    this.search = '';
    await this.#do(async () => {
      await this.#leave();
      const place: Place = this.place.kind === 'deleted' ? { kind: 'all' } : this.place;
      const id = await api.createNote(place);
      await this.refresh(place);
      this.#opened++;
      this.note = await api.note(id);
      setTimeout(() => this.focusNote());
    });
  }

  pin = (ids: string[], pinned: boolean) => this.#change(() => api.pinNotes(ids, pinned));
  reorder = (id: string, other: string, after: boolean) => this.#change(() => api.placeNote(id, other, after));

  async move(ids: string[], folder: string | null) {
    await this.#change(() => api.moveNotes(ids, folder));
    this.stopChoosing();
  }

  async duplicate(ids: string[]) {
    await this.#change(async () => {
      const copies = await api.duplicateNotes(ids);
      this.stopChoosing();
      if (copies.length === 1) this.note = await api.note(copies[0]!);
    });
  }

  /** Moves a note one step in the order given by hand. */
  async step(id: string, by: 1 | -1) {
    const at = this.rows.findIndex((row) => row.id === id);
    const other = this.rows[at + by];
    if (this.byHand && other && other.pinned === this.rows[at]?.pinned) await this.reorder(id, other.id, by > 0);
  }

  async remove(ids: string[]) {
    const next = this.#nextTo(ids);
    await this.#change(async () => {
      await api.deleteNotes(ids);
      this.#gone(ids);
      this.say(ids.length === 1 ? t('deletedOne') : t('deletedMany', { n: ids.length }), () => this.#change(() => api.restoreNotes(ids)));
    });
    this.stopChoosing();
    if (!this.note) await this.open(next);
  }

  async restore(ids: string[]) {
    const next = this.#nextTo(ids);
    await this.#change(async () => {
      await api.restoreNotes(ids);
      this.#gone(ids);
      this.say(ids.length === 1 ? t('restoredOne') : t('restoredMany', { n: ids.length }));
    });
    this.stopChoosing();
    if (!this.note) await this.open(next);
  }

  erase(ids: string[]) {
    const run = async () => {
      const next = this.#nextTo(ids);
      await this.#change(async () => {
        await api.eraseNotes(ids);
        this.#gone(ids);
      });
      this.stopChoosing();
      if (!this.note) await this.open(next);
    };
    this.ask({ title: ids.length === 1 ? t('eraseOne') : t('eraseMany', { n: ids.length }), text: t('eraseText'), action: t('erase'), run });
  }

  #nextTo(ids: string[]): string | null {
    const rest = this.rows.filter((row) => !ids.includes(row.id));
    const at = this.rows.findIndex((row) => ids.includes(row.id));
    return (rest[at] ?? rest.at(-1))?.id ?? null;
  }

  // Folders

  async saveFolder(folder: Folder | null, name: string, parent: string | null, then?: (id: string) => unknown) {
    const id = await api.saveFolder(folder?.id ?? null, name, parent);
    this.dialog = null;
    if (then) await then(id);
    else if (folder) await this.refresh();
    else await this.go({ kind: 'folder', id });
  }

  removeFolder(folder: Folder) {
    const run = async () => {
      await this.#change(async () => {
        await api.deleteFolder(folder.id);
        this.stopChoosing();
      });
      if (!this.rows.some((row) => row.id === this.note?.id)) {
        if (this.note) this.#gone([this.note.id]);
        await this.open(this.rows[0]?.id ?? null);
      }
    };
    this.ask({ title: t('deleteFolderTitle', { name: folder.name }), text: t('deleteFolderText'), action: t('deleteFolder'), run });
  }

  setSort = (sort: Sort | null) =>
    this.#change(async () => {
      await api.setSort(this.place, sort);
      if (this.place.kind !== 'folder' && sort) this.settings = { ...this.settings, sort };
    });

  // The rest

  ask(question: Question) {
    this.dialog = { kind: 'ask', question };
  }

  say(text: string, undo?: () => unknown) {
    clearTimeout(this.#toastTimer);
    this.toast = { text, undo };
    this.#toastTimer = window.setTimeout(() => (this.toast = null), TOAST);
  }

  openPage = (page: Page) => this.#do(() => api.openPage(page));
  openLink = (address: string) => this.#do(() => api.openLink(address));

  async #change(work: () => Promise<unknown>) {
    await this.#do(async () => {
      await this.flush();
      await work();
      await this.refresh();
    });
  }

  async #do(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (error) {
      this.error = asError(error);
    }
  }
}

export const app = new App();
