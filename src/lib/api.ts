/** Calls to the Rust side. In a plain browser (`npm run dev`) fictional notes answer instead. */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { AppError, Chosen, Events, Keep, Language, LoginItem, Note, Page, Place, Scope, Settings, Sort, Taken, Title, Update, Version, View, What } from './types';

export interface Api {
  /** Shows the window. */
  ready(): Promise<void>;
  /** The window heard that the user wants to quit, and saves first. */
  leaving(): Promise<void>;
  /** Something could not be saved: shows the window. */
  stay(): Promise<void>;
  quickSaved(saved: boolean): Promise<void>;
  quit(): Promise<void>;
  on<K extends keyof Events>(event: K, run: (value: Events[K]) => void): Promise<() => void>;
  settings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  view(place: Place, search: string): Promise<View>;
  note(id: string): Promise<Note>;
  createNote(place: Place): Promise<string>;
  saveNote(id: string, text: string, steps: string | null): Promise<void>;
  /** Removes a new note where nothing was written. */
  discardEmpty(id: string): Promise<boolean>;
  pinNotes(ids: string[], pinned: boolean): Promise<void>;
  moveNotes(ids: string[], folder: string | null): Promise<void>;
  placeNote(id: string, other: string, after: boolean): Promise<void>;
  duplicateNotes(ids: string[]): Promise<string[]>;
  deleteNotes(ids: string[]): Promise<void>;
  restoreNotes(ids: string[]): Promise<void>;
  /** For good. */
  eraseNotes(ids: string[]): Promise<void>;
  saveFolder(id: string | null, name: string, parent: string | null): Promise<string>;
  deleteFolder(id: string): Promise<void>;
  setSort(place: Place, sort: Sort | null): Promise<void>;
  /** From the oldest to the newest, without the current text. */
  versions(note: string): Promise<Version[]>;
  version(note: string, version: number): Promise<string>;
  /** Returns the text. What was there is kept as a version. */
  restoreVersion(note: string, version: number): Promise<string>;
  /** Versions that a shorter time would remove. */
  olderThan(keep: Keep): Promise<number>;
  addImage(note: string, data: ArrayBuffer): Promise<string>;
  image(note: string, id: string): Promise<ArrayBuffer>;
  follow(note: string, title: string): Promise<string | null>;
  linked(id: string): Promise<Title[]>;
  titles(search: string): Promise<Title[]>;
  setLocked(ids: string[], locked: boolean): Promise<void>;
  /** Returns the recovery key, only this time. */
  createPassword(password: string): Promise<string>;
  openVault(secret: string): Promise<void>;
  closeVault(): Promise<void>;
  touch(): Promise<void>;
  changePassword(secret: string, password: string): Promise<void>;
  renewRecovery(password: string): Promise<string>;
  /** How many notes went out, or nothing if the user cancels. */
  exportFile(what: What, name: string): Promise<number | null>;
  exportMarkdown(what: What, name: string): Promise<number | null>;
  chooseImport(): Promise<Chosen | null>;
  runImport(how: Taken): Promise<number>;
  cancelImport(): Promise<void>;
  scopeNotes(scope: Scope, locked: boolean): Promise<Note[]>;
  print(): Promise<void>;
  cheatsheet(): Promise<string>;
  /** The first time, writes the cheat sheet. */
  welcome(language: Language): Promise<Settings>;
  quick(): Promise<void>;
  hideQuick(): Promise<void>;
  openInMain(id: string): Promise<void>;
  loginStatus(): Promise<LoginItem>;
  setLogin(on: boolean): Promise<LoginItem>;
  updateStatus(): Promise<Update>;
  checkUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  restart(): Promise<void>;
  openPage(page: Page): Promise<void>;
  openLink(address: string): Promise<void>;
}

const native: Api = {
  ready: () => invoke('ready'),
  leaving: () => invoke('leaving'),
  stay: () => invoke('stay'),
  quickSaved: (saved) => invoke('quick_saved', { saved }),
  quit: () => invoke('quit'),
  on: (event, run) => listen<Events[typeof event]>(event, ({ payload }) => run(payload)),
  settings: () => invoke('settings'),
  saveSettings: (settings) => invoke('save_settings', { settings }),
  view: (place, search) => invoke('view', { place, search }),
  note: (id) => invoke('note', { id }),
  createNote: (place) => invoke('create_note', { place }),
  saveNote: (id, text, steps) => invoke('save_note', { id, text, steps }),
  discardEmpty: (id) => invoke('discard_empty', { id }),
  pinNotes: (ids, pinned) => invoke('pin_notes', { ids, pinned }),
  moveNotes: (ids, folder) => invoke('move_notes', { ids, folder }),
  placeNote: (id, other, after) => invoke('place_note', { id, other, after }),
  duplicateNotes: (ids) => invoke('duplicate_notes', { ids }),
  deleteNotes: (ids) => invoke('delete_notes', { ids }),
  restoreNotes: (ids) => invoke('restore_notes', { ids }),
  eraseNotes: (ids) => invoke('erase_notes', { ids }),
  saveFolder: (id, name, parent) => invoke('save_folder', { id, name, parent }),
  deleteFolder: (id) => invoke('delete_folder', { id }),
  setSort: (place, sort) => invoke('set_sort', { place, sort }),
  versions: (note) => invoke('versions', { note }),
  version: (note, version) => invoke('version', { note, version }),
  restoreVersion: (note, version) => invoke('restore_version', { note, version }),
  olderThan: (keep) => invoke('older_than', { keep }),
  addImage: (note, data) => invoke('add_image', data, { headers: { note } }),
  image: (note, id) => invoke('image', { note, id }),
  follow: (note, title) => invoke('follow', { note, title }),
  linked: (id) => invoke('linked', { id }),
  titles: (search) => invoke('titles', { search }),
  setLocked: (ids, locked) => invoke('set_locked', { ids, locked }),
  createPassword: (password) => invoke('create_password', { password }),
  openVault: (secret) => invoke('open_vault', { secret }),
  closeVault: () => invoke('close_vault'),
  touch: () => invoke('touch'),
  changePassword: (secret, password) => invoke('change_password', { secret, password }),
  renewRecovery: (password) => invoke('renew_recovery', { password }),
  exportFile: (what, name) => invoke('export_file', { what, name }),
  exportMarkdown: (what, name) => invoke('export_markdown', { what, name }),
  chooseImport: () => invoke('choose_import'),
  runImport: (how) => invoke('run_import', { how }),
  cancelImport: () => invoke('cancel_import'),
  scopeNotes: (scope, locked) => invoke('scope_notes', { scope, locked }),
  print: () => invoke('print'),
  cheatsheet: () => invoke('cheatsheet'),
  welcome: (language) => invoke('welcome', { language }),
  quick: () => invoke('quick'),
  hideQuick: () => invoke('hide_quick'),
  openInMain: (id) => invoke('open_in_main', { id }),
  loginStatus: () => invoke('login_status'),
  setLogin: (on) => invoke('set_login', { on }),
  updateStatus: () => invoke('update_status'),
  checkUpdate: () => invoke('check_update'),
  installUpdate: () => invoke('install_update'),
  restart: () => invoke('restart'),
  openPage: (page) => invoke('open_page', { page }),
  openLink: (address) => invoke('open_link', { address }),
};

export const api: Api = import.meta.env.DEV && typeof document !== 'undefined' && !isTauri() ? (await import('./demo')).demo : native;

export function asError(error: unknown): AppError {
  if (error && typeof error === 'object' && 'code' in error) return error as AppError;
  return { code: 'unknown', detail: String(error) };
}
