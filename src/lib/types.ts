export type Sort = 'edited' | 'created' | 'title' | 'custom';
export type Language = 'en' | 'es';
export type Theme = 'system' | 'dark' | 'light';
export type Place = { kind: 'all' } | { kind: 'folder'; id: string } | { kind: 'deleted' };

export interface Folder { id: string; name: string; parent: string | null; count: number }

export interface Row {
  id: string;
  title: string;
  preview: string;
  folder: string | null;
  pinned: boolean;
  created: number;
  edited: number;
  deleted: number | null;
}

export interface Note extends Row { text: string }

export interface View {
  place: Place;
  folders: Folder[];
  total: number;
  deleted: number;
  sort: Sort;
  own_sort: boolean;
  notes: Row[];
}

export interface Settings { language: Language; theme: Theme; sort: Sort }
export interface AppError { code: string; detail: string }
export type Page = 'project' | 'sourceforge' | 'author' | 'license';
export type MenuEvent = 'about' | 'settings' | 'quit' | 'new-note' | 'new-folder' | 'duplicate' | 'undo' | 'redo' | 'search' | 'code';
