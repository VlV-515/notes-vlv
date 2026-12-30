/** Fictional notes that live in memory, for `npm run dev`. */
import type { Api } from './api';
import type { Folder, Note, Place, Row, Settings, View } from './types';

const hour = 3_600_000;
const clean = (line: string) => line.replace(/^[#>\-\s]+/, '').replace(/^\[.\] /, '').replace(/\*\*|`/g, '').replace(/\[(.+?)\]\(.+?\)/g, '$1').trim();
const lines = (text: string) => text.split('\n').map(clean).filter(Boolean);
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const wait = () => new Promise((done) => setTimeout(done, 15));

const query = new URLSearchParams(location.search);
let settings: Settings = {
  language: query.get('language') === 'es' ? 'es' : 'en', theme: query.get('theme') === 'light' ? 'light' : 'dark', sort: 'edited', keep: 'week', lock_after: 5, menu_bar: true,
  shortcut: { keys: 'control+alt+KeyN', label: '⌃⌥N' }, auto_update: true, welcomed: true, cheatsheet: null,
};
let vault: View['vault'] = 'none';
let password = '';
const images = new Map<string, ArrayBuffer>();
const past = new Map<string, { id: number; time: number; text: string }[]>();
let folders: (Folder & { sort: Settings['sort'] | null })[] = [
  { id: 'f1', name: 'Personal', parent: null, count: 0, sort: null },
  { id: 'f2', name: 'Travel', parent: 'f1', count: 0, sort: null },
  { id: 'f3', name: 'Recipes', parent: null, count: 0, sort: null },
];
let serial = 0;
const make = (folder: string | null, age: number, text: string, pinned = false): Note => {
  const [title = '', ...rest] = lines(text);
  const time = Date.now() - age * hour;
  return { id: `n${++serial}`, title, preview: rest.join(' ').slice(0, 160), folder, pinned, created: time - hour, edited: time, deleted: null, locked: false, text, steps: null, closed: false, linked: 0 };
};
// In the order given by hand.
let notes: Note[] = [
  make('f2', 1, '# Trip to Oaxaca\n\nFour days in **November**, without *rushing*.\n\n## Before leaving\n\n- [x] Book the hotel\n- [x] Buy the bus tickets\n- [ ] Download the [map](https://example.com)\n\n> Try the black mole at the market, stall 14.\n\n---\n\n1. Museum\n2. Market\n\n```js\nconst days = 4;\n```', true),
  make('f2', 26, '# Packing list\n\n- [ ] Jacket\n- [ ] Charger\n- [x] Sunscreen'),
  make('f1', 74, '# Garden ideas\n\nLavender by the window.\n\n> Water it only once a week.'),
  make('f3', 220, '# Pizza dough\n\n500 g flour, 325 g water, 10 g salt.\n\n1. Mix\n2. Rest for **24 hours**\n3. Bake'),
  make(null, 300, '# Books to read\n\n- Three from the library\n- One from the shelf'),
];
const amount = Number(query.get('notes') ?? 0);
for (let i = 0; i < amount; i++) notes.push(make(null, 400 + i, `# Note ${i + 1}\n\nSome fictional text.`));

const find = (id: string) => {
  const note = notes.find((one) => one.id === id);
  if (!note) throw { code: 'missing', detail: '' };
  return note;
};
const inside = (id: string): string[] => [id, ...folders.filter((folder) => folder.parent === id).flatMap((folder) => inside(folder.id))];
const tagsOf = (note: Note) => [...note.text.matchAll(/(?<=^|\s)#(\p{L}[\p{L}\p{N}_/-]*)/gmu)].map((one) => one[1]!);
const linksTo = (note: Note) => notes.filter((one) => !one.deleted && one !== note && fold(one.text).includes(`[[${fold(note.title)}`));
const rows = (place: Place, search: string): Row[] => {
  const words = fold(search.trim());
  const sort = (place.kind === 'folder' && folders.find((folder) => folder.id === place.id)?.sort) || settings.sort;
  const compare = {
    edited: (a: Row, b: Row) => b.edited - a.edited,
    created: (a: Row, b: Row) => b.created - a.created,
    title: (a: Row, b: Row) => a.title.localeCompare(b.title),
    custom: () => 0,
  }[sort];
  const within = place.kind === 'folder' ? inside(place.id) : [];
  return notes
    .filter((note) => (words ? !note.deleted && fold(note.text).includes(words) : place.kind === 'deleted' ? note.deleted : !note.deleted && (place.kind === 'all' || (place.kind === 'tag' && tagsOf(note).some((tag) => fold(tag) === place.id)) || within.includes(note.folder ?? ''))))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || compare(a, b))
    .map(({ text: _, steps: __, closed: ___, linked: ____, ...row }) => (row.locked && vault !== 'open' ? { ...row, preview: '' } : row));
};
const place = (note: Note, other: string, after: boolean) => {
  notes = notes.filter((one) => one !== note);
  notes.splice(notes.indexOf(find(other)) + Number(after), 0, note);
};

export const demo: Api = {
  ready: async () => {},
  leaving: async () => {},
  stay: async () => {},
  quickSaved: async () => {},
  quit: async () => {},
  on: async () => () => {},
  settings: async () => ({ ...settings }),
  saveSettings: async (next) => void (settings = { ...next }),
  view: async (asked, search) => {
    await wait();
    const folder = asked.kind === 'folder' ? folders.find((one) => one.id === asked.id) : undefined;
    const where: Place = asked.kind === 'folder' && !folder ? { kind: 'all' } : asked;
    const own = folder?.sort ?? null;
    const live = notes.filter((note) => !note.deleted);
    return {
      place: where,
      folders: folders
        .map(({ sort: _, ...folder }) => ({ ...folder, count: live.filter((note) => inside(folder.id).includes(note.folder ?? '')).length }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      tags: [...new Set(live.flatMap(tagsOf))].map((name) => ({ id: fold(name), name, count: live.filter((note) => tagsOf(note).includes(name)).length })),
      vault,
      locked: live.filter((note) => note.locked).length,
      total: live.length,
      deleted: notes.length - live.length,
      sort: own ?? settings.sort,
      own_sort: !!own,
      notes: rows(where, search),
    };
  },
  note: async (id) => {
    const note = { ...find(id), linked: linksTo(find(id)).length };
    return note.locked && vault !== 'open' ? { ...note, text: '', preview: '', closed: true } : note;
  },
  createNote: async (where) => {
    const note = make(where.kind === 'folder' ? where.id : null, 0, '');
    note.created = note.edited;
    notes.unshift(note);
    return note.id;
  },
  saveNote: async (id, text) => {
    const note = find(id);
    if (note.text.trim() && text !== note.text) past.set(id, [...(past.get(id) ?? []), { id: ++serial, time: note.edited, text: note.text }]);
    const [title = '', ...rest] = lines(text);
    Object.assign(find(id), { text, title, preview: rest.join(' ').slice(0, 160), edited: Date.now() + 1 });
  },
  discardEmpty: async (id) => {
    const note = find(id);
    if (note.text || note.edited !== note.created) return false;
    notes = notes.filter((one) => one !== note);
    return true;
  },
  pinNotes: async (ids, pinned) => ids.forEach((id) => (find(id).pinned = pinned)),
  moveNotes: async (ids, folder) => ids.forEach((id) => (find(id).folder = folder)),
  placeNote: async (id, other, after) => place(find(id), other, after),
  duplicateNotes: async (ids) =>
    ids.map((id) => {
      const copy = { ...find(id), id: `n${++serial}`, edited: Date.now(), created: Date.now() - 1 };
      notes.push(copy);
      place(copy, id, true);
      return copy.id;
    }),
  deleteNotes: async (ids) => ids.forEach((id) => Object.assign(find(id), { deleted: Date.now(), pinned: false })),
  restoreNotes: async (ids) => ids.forEach((id) => (find(id).deleted = null)),
  eraseNotes: async (ids) => void (notes = notes.filter((note) => !ids.includes(note.id))),
  saveFolder: async (id, name, parent) => {
    if (!name.trim()) throw { code: 'name', detail: '' };
    const old = folders.find((folder) => folder.id === id);
    if (old) return Object.assign(old, { name: name.trim(), parent }).id;
    const folder = { id: `f${++serial + 10}`, name: name.trim(), parent, count: 0, sort: null };
    folders.push(folder);
    return folder.id;
  },
  deleteFolder: async (id) => {
    const gone = inside(id);
    for (const note of notes) if (gone.includes(note.folder ?? '')) Object.assign(note, { deleted: note.deleted ?? Date.now(), pinned: false, folder: null });
    folders = folders.filter((folder) => !gone.includes(folder.id));
  },
  setSort: async (where, sort) => {
    if (where.kind === 'folder') folders.find((folder) => folder.id === where.id)!.sort = sort;
    else settings.sort = sort ?? 'edited';
  },
  versions: async (note) => (past.get(note) ?? []).map(({ id, time }) => ({ id, time })),
  version: async (note, version) => past.get(note)!.find((one) => one.id === version)!.text,
  restoreVersion: async (note, version) => past.get(note)!.find((one) => one.id === version)!.text,
  olderThan: async (keep) => (keep === 'day' ? 3 : 0),
  addImage: async (note, data) => {
    const id = `i${++serial}`;
    images.set(`${note} ${id}`, data);
    return id;
  },
  image: async (note, id) => images.get(`${note} ${id}`) ?? Promise.reject({ code: 'missing', detail: '' }),
  follow: async (_, title) => notes.find((note) => !note.deleted && fold(note.title) === fold(title))?.id ?? null,
  linked: async (id) => linksTo(find(id)).map(({ id, title }) => ({ id, title })),
  titles: async (search) => notes.filter((note) => !note.deleted && fold(note.title).includes(fold(search))).map(({ id, title }) => ({ id, title })),
  setLocked: async (ids, locked) => ids.forEach((id) => (find(id).locked = locked)),
  createPassword: async (next) => {
    [password, vault] = [next, 'open'];
    return 'FAKE-KEYS-ONLY-FORT-HEDE-MOOF-THIS-APPS';
  },
  openVault: async (secret) => {
    if (secret !== password) throw { code: 'password', detail: '' };
    vault = 'open';
  },
  closeVault: async () => void (vault = 'closed'),
  touch: async () => {},
  changePassword: async (_, next) => void ([password, vault] = [next, 'open']),
  renewRecovery: async () => 'FAKE-KEYS-ONLY-FORT-HEDE-MOOF-THIS-APPS',
  exportFile: async () => notes.length,
  exportMarkdown: async () => notes.length,
  chooseImport: async () => ({ kind: 'file', name: 'Fictional.notesvlv', info: { made: Date.now() - 40 * hour, notes: 12, folders: 3, versions: 48, old: 5, images: 2, locked: 2, existing: 1, password: true } }),
  runImport: async () => 12,
  cancelImport: async () => {},
  scopeNotes: async (scope) => notes.filter((note) => !note.deleted && (scope.kind !== 'notes' || scope.ids.includes(note.id))),
  print: async () => window.print(),
  cheatsheet: async () => {
    const kept = notes.find((note) => note.id === settings.cheatsheet && !note.deleted);
    if (kept) return kept.id;
    const { default: text } = await (settings.language === 'es' ? import('../../src-tauri/src/cheatsheet/es.md?raw') : import('../../src-tauri/src/cheatsheet/en.md?raw'));
    const note = make(null, 0, text);
    notes.unshift(note);
    settings.cheatsheet = note.id;
    return note.id;
  },
  welcome: async () => ({ ...settings }),
  quick: async () => {},
  hideQuick: async () => {},
  openInMain: async () => {},
  loginStatus: async () => 'off',
  setLogin: async (on) => (on ? 'on' : 'off'),
  updateStatus: async () => ({ phase: 'idle', version: null, notes: '', percent: 0, error: null }),
  checkUpdate: async () => {},
  installUpdate: async () => {},
  restart: async () => {},
  openPage: async () => {},
  openLink: async (address) => console.info('open', address),
};
