export type Sort = 'edited' | 'created' | 'title' | 'custom';
export type Language = 'en' | 'es';
export type Theme = 'system' | 'dark' | 'light';
export type Place = { kind: 'all' } | { kind: 'folder' | 'tag'; id: string } | { kind: 'deleted' };

export type Keep = 'day' | 'week' | 'two_weeks' | 'month';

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
  /** Its text is encrypted. The title is not. */
  locked: boolean;
}

export interface Note extends Row {
  text: string;
  /** Undo steps, as the editor wrote them. */
  steps: string | null;
  /** Locked, and the password was not given. The text is empty. */
  closed: boolean;
  /** How many notes link here. */
  linked: number;
}
export interface Version { id: number; time: number }
export interface Tag { id: string; name: string; count: number }
export interface Title { id: string; title: string }

export interface View {
  place: Place;
  folders: Folder[];
  tags: Tag[];
  total: number;
  deleted: number;
  sort: Sort;
  own_sort: boolean;
  notes: Row[];
  vault: 'none' | 'closed' | 'open';
  /** How many notes are locked. */
  locked: number;
}

export interface Shortcut { keys: string; label: string }
export interface Settings {
  language: Language;
  theme: Theme;
  sort: Sort;
  keep: Keep;
  /** Minutes. 0 is only when quitting. */
  lock_after: number;
  menu_bar: boolean;
  shortcut: Shortcut | null;
  auto_update: boolean;
  /** Rust changes these two. */
  welcomed: boolean;
  cheatsheet: string | null;
}

export type Scope = { kind: 'all' } | { kind: 'folder'; ids: string } | { kind: 'notes'; ids: string[] };
export interface What { scope: Scope; history: boolean; images: boolean; locked: boolean }
export type Conflict = 'both' | 'replace' | 'skip';
export interface Taken { history: boolean; old: boolean; locked: boolean; conflict: Conflict; password: string | null }
/** What a file has. */
export interface Info {
  made: number;
  notes: number;
  folders: number;
  versions: number;
  old: number;
  images: number;
  locked: number;
  existing: number;
  password: boolean;
}
export type Chosen = { kind: 'file'; name: string; info: Info } | { kind: 'texts'; count: number; failed: number; first: string | null };

export type LoginItem = 'off' | 'on' | 'approval';
export type Phase = 'idle' | 'checking' | 'latest' | 'found' | 'downloading' | 'ready' | 'installing' | 'installed';
export interface Update { phase: Phase; version: string | null; notes: string; percent: number; error: AppError | null }

export interface AppError { code: string; detail: string }
export type Page = 'project' | 'sourceforge' | 'author' | 'license';
export type MenuEvent =
  | 'about' | 'settings' | 'quit' | 'new-note' | 'new-folder' | 'duplicate' | 'undo' | 'redo' | 'search' | 'code'
  | 'history' | 'import' | 'export' | 'print' | 'lock-now' | 'cheatsheet' | 'updates';
/** What Rust says on its own. */
export interface Events {
  menu: MenuEvent;
  /** The other window saved this note. */
  changed: string;
  'vault-closed': null;
  'update-changed': null;
  'open-note': string;
  'quick-shown': null;
  'quick-close': null;
  'quick-save': null;
}
