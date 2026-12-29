/** Calls to the Rust side. In a plain browser (`npm run dev`) fictional notes answer instead. */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { AppError, MenuEvent, Note, Page, Place, Settings, Sort, View } from './types';

export interface Api {
  /** Shows the window. */
  ready(): Promise<void>;
  quit(): Promise<void>;
  onMenu(run: (event: MenuEvent) => void): Promise<unknown>;
  settings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  view(place: Place, search: string): Promise<View>;
  note(id: string): Promise<Note>;
  createNote(place: Place): Promise<string>;
  saveNote(id: string, text: string): Promise<void>;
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
  openPage(page: Page): Promise<void>;
  openLink(address: string): Promise<void>;
}

const native: Api = {
  ready: () => invoke('ready'),
  quit: () => invoke('quit'),
  onMenu: (run) => listen<MenuEvent>('menu', (event) => run(event.payload)),
  settings: () => invoke('settings'),
  saveSettings: (settings) => invoke('save_settings', { settings }),
  view: (place, search) => invoke('view', { place, search }),
  note: (id) => invoke('note', { id }),
  createNote: (place) => invoke('create_note', { place }),
  saveNote: (id, text) => invoke('save_note', { id, text }),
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
  openPage: (page) => invoke('open_page', { page }),
  openLink: (address) => invoke('open_link', { address }),
};

export const api: Api = !isTauri() && import.meta.env.DEV ? (await import('./demo')).demo : native;

export function asError(error: unknown): AppError {
  if (error && typeof error === 'object' && 'code' in error) return error as AppError;
  return { code: 'unknown', detail: String(error) };
}
