/** What is on screen and what can be done. Components call this; they do not call Rust on their own. */
import { api, asError } from './api';
import { type Change, change } from './changes';
import { fold } from './complete';
import { keepText, language, t } from './i18n.svelte';
import { forgetPictures } from './images';
import type { Target } from './live';
import type { AppError, Folder, Info, Keep, Note, Page, Place, Row, Scope, Settings, Sort, Theme, Title, Update, Version, View } from './types';

/** How long after the last key a note is saved. */
const SAVE_AFTER = 250;
const TOAST = 6000;
/** While the locked notes are open, Rust hears this often that someone is here. */
const HERE = 30_000;

export interface Question { title: string; text: string; action: string; run: () => unknown; /** Shown again after the answer. */ back?: Dialog }
export type Tab = 'general' | 'history' | 'locked' | 'quick' | 'files' | 'updates' | 'about';
/** Asking for the password, choosing the first one or another, and the recovery key. */
export type VaultMode = 'open' | 'create' | 'change' | 'reset' | 'recovery';
/** What the open note said before. `at` past the last one is now. */
export interface Past { versions: Version[]; at: number; text: string; now: string; /** Two versions in a row, the first one at `from`. */ pair: { from: number; before: string; after: string } | null }
export type Dialog =
  | { kind: 'folder'; folder: Folder | null; parent: string | null; then?: (id: string) => unknown }
  | { kind: 'settings'; tab: Tab }
  | { kind: 'vault'; mode: VaultMode; then?: () => unknown }
  | { kind: 'export'; scope: Scope }
  | { kind: 'import'; name: string; info: Info }
  | { kind: 'ask'; question: Question };

class App {
  settings = $state<Settings>({
    language: 'en', theme: 'system', sort: 'edited', keep: 'week', lock_after: 5, menu_bar: true, shortcut: null, auto_update: false, welcomed: true, cheatsheet: null,
  });
  view = $state.raw<View | null>(null);
  note = $state.raw<Note | null>(null);
  /** What the open note says now. */
  text = $state.raw('');
  past = $state.raw<Past | null>(null);
  /** The list of changes beside the history. */
  changes = $state(true);
  /** The history shows two versions side by side. */
  split = $state(typeof document !== 'undefined' && localStorage.getItem('split') === 'yes');
  update = $state.raw<Update>({ phase: 'idle', version: null, notes: '', percent: 0, error: null });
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
  /** The undo steps of a note. Set by the editor. */
  steps: (id: string) => string | null = () => null;
  /** Puts another text in the open note, as a step that can be undone. Set by the editor. */
  replaceText: (text: string) => void = () => {};
  /** Puts the cursor in the note. Set by the editor. */
  focusNote: () => void = () => {};

  #unsaved = new Map<string, string>();
  #saving: Promise<void> = Promise.resolve();
  #timer = 0;
  #asked = 0;
  #opened = 0;
  #toastTimer = 0;
  #seen = 0;
  /** Locked notes that were opened: the editor remembers what they say. */
  #secret = new Set<string>();

  async start() {
    try {
      this.settings = await api.settings();
      if (!this.settings.welcomed) this.settings = await api.welcome(navigator.language.startsWith('es') ? 'es' : 'en');
      this.#show();
      this.view = await api.view({ kind: 'all' }, '');
      this.broken = null;
      const first = this.rows[0];
      if (first) await this.#take(first.id);
      this.loadUpdate();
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
  /** Asks first when versions would go away. */
  async setKeep(keep: Keep) {
    await this.#do(async () => {
      const gone = await api.olderThan(keep);
      const run = () => this.set({ keep });
      if (!gone) return run();
      this.ask({ title: t('keepTitle', { keep: keepText(keep) }), text: t('keepText', { n: gone }), action: t('keepAction'), run, back: { kind: 'settings', tab: 'history' } });
    });
  }
  setTheme = (theme: Theme) => this.set({ theme });

  // Saving

  write(id: string, text: string) {
    this.#unsaved.set(id, text);
    if (id === this.note?.id) this.text = text;
    // Dictating uses neither the keyboard nor the pointer.
    this.here();
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => this.flush(), SAVE_AFTER);
  }

  /** Saves what was written. If it fails, the text stays here and the notice offers to try again. */
  flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#saving = this.#saving.then(async () => {
      if (!this.#unsaved.size) return;
      let failed: AppError | null = null;
      // One that cannot be saved does not stop the others.
      for (const [id, text] of [...this.#unsaved]) {
        try {
          await api.saveNote(id, text, this.steps(id));
        } catch (error) {
          const { code, detail } = asError(error);
          // Deleted while a key was still on its way: there is nowhere to write.
          if (code !== 'deleted' && code !== 'missing') {
            failed = { code, detail };
            continue;
          }
        }
        // Something else may have been written in the meantime.
        if (this.#unsaved.get(id) === text) this.#unsaved.delete(id);
      }
      if (failed) this.error = failed;
      else if (this.error?.code === 'store') this.error = null;
      await this.#do(() => this.refresh());
    });
    return this.#saving;
  }
  get unsaved() {
    return this.#unsaved.size > 0;
  }

  async quit() {
    // From here on Rust waits for this window, even if saving takes long or fails.
    await api.leaving();
    await this.flush();
    if (this.unsaved) return api.stay();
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
    if (row && this.note) this.note = { ...this.note, ...row };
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
      if (!id) this.note = this.past = null;
      else await this.#take(id, () => opened === this.#opened);
    });
  }

  /** Brings a note, open or not. */
  async #take(id: string, wanted = () => true) {
    let note = await api.note(id);
    if (!wanted()) return;
    if (note.locked && !note.closed) this.#secret.add(id);
    // What could not be saved yet is newer.
    const written = this.#unsaved.get(id);
    if (written !== undefined && !note.closed) note = { ...note, text: written };
    this.past = null;
    this.text = note.text;
    this.note = note;
  }

  /** The open note may say something else now, because of the quick note or of an import. */
  async #again() {
    const id = this.note?.id;
    if (!id || this.#unsaved.has(id)) return;
    const note = await api.note(id);
    if (this.note?.id !== id || this.#unsaved.has(id)) return;
    if (note.closed || this.note.closed) return this.#take(id);
    if (note.locked) this.#secret.add(id);
    this.note = { ...this.note, ...note, text: this.note.text, steps: this.note.steps };
    if (note.text === this.text) return;
    this.past = null;
    this.replaceText(note.text);
  }
  changedElsewhere = (id: string) =>
    this.#do(async () => {
      await this.refresh();
      if (id === this.note?.id) await this.#again();
    });
  imported = () =>
    this.#do(async () => {
      await this.refresh();
      await this.#again();
    });

  /** Opens a note from anywhere, also if the list does not have it. */
  async reveal(id: string) {
    this.stopChoosing();
    if (!this.rows.some((row) => row.id === id)) {
      this.search = '';
      await this.#do(async () => {
        await this.#leave();
        await this.refresh({ kind: 'all' });
      });
    }
    await this.open(id);
  }

  /** Saves the open note, or removes it if it is new and nothing was written. */
  async #leave(): Promise<boolean> {
    await this.flush();
    const { note } = this;
    if (!note || note.locked || note.title || note.preview || note.edited !== note.created || note.deleted || this.#unsaved.has(note.id)) return false;
    const gone = await api.discardEmpty(note.id);
    if (gone) this.#gone([note.id]);
    return gone;
  }

  #gone(ids: string[]) {
    this.forget(ids);
    if (this.note && ids.includes(this.note.id)) this.note = this.past = null;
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
      this.#opened++;
      // Before the list: whoever sees the new note there may already be typing.
      await this.#take(id);
      await this.refresh(place);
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
      if (copies.length === 1) await this.#take(copies[0]!);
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

  // History

  async openHistory() {
    const { note } = this;
    if (this.past) return void (this.past = null);
    if (!note || note.closed || note.deleted) return;
    await this.#do(async () => {
      await this.flush();
      const versions = await api.versions(note.id);
      if (!versions.length) return this.say(t('noHistory'));
      if (note.id === this.note?.id) await this.#see(versions, versions.length - 1);
    });
  }
  seeVersion = (at: number) =>
    this.#do(async () => {
      if (this.past) await this.#see(this.past.versions, at);
    });
  /** What changed in each version, the newest first. The last place is now. Stops when `wanted` says no. */
  async tellChanges({ versions, now }: Past, tell: (at: number, change: Change) => void, wanted: () => boolean) {
    const id = this.note?.id;
    if (!id) return;
    await this.#do(async () => {
      let after = now;
      for (let at = versions.length; at > 0 && wanted(); at--) {
        const before = await api.version(id, versions[at - 1]!.id);
        if (!wanted()) return;
        tell(at, change(before, after));
        after = before;
      }
    });
  }
  setSplit(on: boolean) {
    this.split = on;
    localStorage.setItem('split', on ? 'yes' : 'no');
    if (this.past) this.seeVersion(this.past.at);
  }
  #turn = 0;
  async #see(versions: Version[], at: number) {
    const id = this.note!.id;
    const turn = ++this.#turn;
    const read = async (at: number) => (versions[at] ? api.version(id, versions[at].id) : this.text);
    const text = await read(at);
    // What this version changed. Before the oldest one there is nothing: it goes with the next.
    const from = Math.max(at - 1, 0);
    const pair = this.split ? { from, before: await read(from), after: await read(from + 1) } : null;
    // Moving the slider fast asks for several. Only the last one counts.
    if (this.note?.id === id && turn === this.#turn) this.past = { versions, at, text, now: this.text, pair };
  }
  async restoreVersion() {
    const { note, past } = this;
    const version = past?.versions[past.at];
    if (!note || !version) return;
    await this.#do(async () => {
      await this.flush();
      const text = await api.restoreVersion(note.id, version.id);
      this.say(t('versionRestored'));
      // Another note may be open by now.
      if (this.note?.id !== note.id) return this.forget([note.id]);
      this.past = null;
      this.replaceText(text);
    });
  }

  // Links

  async follow({ kind, to }: Target) {
    const { note } = this;
    if (kind === 'link') return this.openLink(to);
    if (kind === 'tag') return this.go({ kind: 'tag', id: fold(to) });
    if (!note) return;
    await this.#do(async () => {
      await this.flush();
      let id = await api.follow(note.id, to);
      if (!id) {
        id = await api.createNote({ kind: 'all' });
        await api.saveNote(id, `# ${to}\n\n`, null);
        this.say(t('noteMade', { title: to }));
        await this.refresh();
      }
      await this.reveal(id);
    });
  }
  linked = async (): Promise<Title[]> => (this.note ? api.linked(this.note.id) : []);

  /** Keeps an image for a note. */
  async addImage(note: string, file: File): Promise<string | null> {
    try {
      return await api.addImage(note, await file.arrayBuffer());
    } catch (error) {
      this.error = asError(error);
      return null;
    }
  }

  // Locked notes

  async lock(ids: string[], locked: boolean) {
    const vault = this.view?.vault;
    const run = async () => {
      await this.#change(async () => {
        await api.setLocked(ids, locked);
        // The editor may remember them from before.
        if (locked) for (const id of ids) this.#secret.add(id);
        if (this.note && ids.includes(this.note.id)) await this.#take(this.note.id);
        this.say(locked ? t(ids.length === 1 ? 'lockedOne' : 'lockedMany', { n: ids.length }) : t(ids.length === 1 ? 'unlockedOne' : 'unlockedMany', { n: ids.length }));
      });
      this.stopChoosing();
    };
    if (vault === 'open') return run();
    this.dialog = { kind: 'vault', mode: vault === 'closed' ? 'open' : 'create', then: run };
  }

  /** Runs `work` with the locked notes open, and shows them. Errors go to who asked. */
  async unlock(work: () => Promise<unknown>) {
    await work();
    await this.#do(async () => {
      await this.refresh();
      if (this.note?.closed) await this.#take(this.note.id);
      if (this.unsaved) await this.flush();
    });
  }

  async lockNow() {
    if (this.view?.vault !== 'open') return;
    await this.flush();
    if (this.unsaved) return;
    await this.#do(() => api.closeVault());
    await this.vaultClosed();
  }

  /** Nothing of the locked notes stays here. */
  vaultClosed = async () => {
    this.forget([...this.#secret]);
    this.#secret.clear();
    forgetPictures();
    this.past = null;
    if (this.dialog?.kind === 'export') this.dialog = null;
    await this.#do(async () => {
      if (this.note?.locked) await this.#take(this.note.id);
      await this.refresh();
    });
  };

  /** Someone is using the app. */
  here = () => {
    if (this.view?.vault !== 'open' || Date.now() - this.#seen < HERE) return;
    this.#seen = Date.now();
    api.touch();
  };

  // Files

  export(scope?: Scope) {
    this.dialog = { kind: 'export', scope: scope ?? (this.note ? { kind: 'notes', ids: [this.note.id] } : { kind: 'all' }) };
  }

  async import() {
    this.dialog = null;
    await this.#do(async () => {
      await this.flush();
      const chosen = await api.chooseImport();
      if (!chosen) return;
      if (chosen.kind === 'file') return void (this.dialog = { kind: 'import', name: chosen.name, info: chosen.info });
      await this.refresh();
      this.say(t(chosen.count === 1 ? 'importedOne' : 'importedMany', { n: chosen.count }) + (chosen.failed ? ` ${t('importFailed', { n: chosen.failed })}` : ''));
      if (chosen.first) await this.reveal(chosen.first);
    });
  }

  /** Shows the window of macOS to print or save as PDF. */
  async print(scope: Scope, locked = true, warned = false) {
    this.dialog = null;
    await this.#do(async () => {
      await this.flush();
      const notes = await api.scopeNotes(scope, locked);
      if (!notes.length) return this.say(t('nothingToPrint'));
      if (!warned && notes.some((note) => note.locked)) return this.ask({ title: t('printLockedTitle'), text: t('printLockedText'), action: t('print'), run: () => this.print(scope, locked, true) });
      const { printed } = await import('./print');
      await printed(notes);
      await api.print();
    });
  }

  openCheatsheet = () =>
    this.#do(async () => {
      this.dialog = null;
      await this.flush();
      const id = await api.cheatsheet();
      this.settings = await api.settings();
      await this.refresh();
      await this.reveal(id);
    });

  // Updates

  loadUpdate = () =>
    this.#do(async () => {
      this.update = await api.updateStatus();
      if (this.update.phase !== 'installed') return;
      await this.flush();
      if (this.unsaved) await api.stay();
      else await api.restart();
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
