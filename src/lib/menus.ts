/** What the menus offer. */
import { Calendar, Copy, Folder as FolderIcon, FolderInput, FolderPlus, Hash, History, Image, Link, ListChecks, ListCollapse, Lock, LockOpen, Minus, NotebookText, Pencil, Pin, PinOff, Printer, RotateCcw, SquareCode, Table, Trash2, Upload } from '@lucide/svelte';
import type { Item } from '../components/Menu.svelte';
import { app } from './app.svelte';
import type { Command } from './complete';
import { tree } from './folders';
import { t } from './i18n.svelte';
import type { Row, Sort } from './types';

type Items = (Item | 'line')[];

/** What the insert button offers. */
export const insertIcons: { [name in Command]?: Item['icon'] } = {
  toggle: ListCollapse, code: SquareCode, table: Table, divider: Minus, image: Image, note: Link, today: Calendar,
};

/** `open` shows another menu in the same place. */
export function noteMenu(rows: Row[], open: (items: Items, label: string) => void): Items {
  const ids = rows.map((row) => row.id);
  if (rows.every((row) => row.deleted)) {
    return [
      { label: t('restore'), icon: RotateCcw, run: () => app.restore(ids) },
      'line',
      { label: t('erase'), icon: Trash2, danger: true, run: () => app.erase(ids) },
    ];
  }
  const pinned = rows.every((row) => row.pinned);
  const locked = rows.every((row) => row.locked);
  /** Its text cannot be read now. */
  const closed = app.view?.vault !== 'open' && rows.some((row) => row.locked);
  const single = rows.length === 1 && rows[0]!.id === app.note?.id;
  const items: Items = [
    { label: pinned ? t('unpin') : t('pin'), icon: pinned ? PinOff : Pin, run: () => app.pin(ids, !pinned) },
    { label: t('duplicate'), icon: Copy, disabled: closed, run: () => app.duplicate(ids) },
    { label: t('move'), icon: FolderInput, run: () => open(moveMenu(rows), t('move')) },
  ];
  if (!app.many) items.push({ label: t('choose'), icon: ListChecks, run: () => { app.choosing = true; app.chosen = ids; } });
  items.push(
    'line',
    { label: t(locked ? 'unlock' : 'lock'), icon: locked ? LockOpen : Lock, run: () => app.lock(ids, !locked) },
    ...(single ? [{ label: t('history'), icon: History, disabled: closed, run: () => app.openHistory() }] : []),
    { label: t('export'), icon: Upload, run: () => app.export({ kind: 'notes', ids }) },
    { label: t('printMenu'), icon: Printer, disabled: closed, run: () => app.print({ kind: 'notes', ids }) },
  );
  return [...items, 'line', { label: t('delete'), icon: Trash2, danger: true, run: () => app.remove(ids) }];
}

export function moveMenu(rows: Row[]): Items {
  const ids = rows.map((row) => row.id);
  const all = (folder: string | null) => rows.every((row) => row.folder === folder);
  return [
    { label: t('noFolder'), icon: NotebookText, checked: all(null), run: () => app.move(ids, null) },
    ...tree(app.view?.folders ?? []).map(({ folder, depth }) => ({ label: folder.name, icon: FolderIcon, depth, checked: all(folder.id), run: () => app.move(ids, folder.id) })),
    'line',
    { label: t('newFolder'), icon: FolderPlus, run: () => (app.dialog = { kind: 'folder', folder: null, parent: null, then: (id) => app.move(ids, id) }) },
  ];
}

export function placeMenu(): Items {
  const { view, place } = app;
  if (!view) return [];
  return [
    { label: t('all'), icon: NotebookText, note: view.total, checked: place.kind === 'all', run: () => app.go({ kind: 'all' }) },
    ...tree(view.folders).map(({ folder, depth }) => ({
      label: folder.name, icon: FolderIcon, depth, note: folder.count,
      checked: place.kind === 'folder' && place.id === folder.id,
      run: () => app.go({ kind: 'folder', id: folder.id }),
      extra: { label: t('editNamed', { name: folder.name }), icon: Pencil, run: () => (app.dialog = { kind: 'folder', folder, parent: null }) },
    })),
    ...(view.tags.length ? ['line' as const] : []),
    ...view.tags.map((tag) => ({ label: tag.name, icon: Hash, note: tag.count, checked: place.kind === 'tag' && place.id === tag.id, run: () => app.go({ kind: 'tag', id: tag.id }) })),
    ...(view.tags.length ? ['line' as const] : []),
    { label: t('deleted'), icon: Trash2, note: view.deleted, checked: place.kind === 'deleted', run: () => app.go({ kind: 'deleted' }) },
    'line',
    { label: t('newFolder'), icon: FolderPlus, run: () => newFolder() },
  ];
}

export const newFolder = () => (app.dialog = { kind: 'folder', folder: null, parent: app.place.kind === 'folder' ? app.place.id : null });

export const sorts: Sort[] = ['edited', 'created', 'title', 'custom'];

export function sortMenu(): Items {
  const { view, place } = app;
  const own = place.kind === 'folder';
  const items: Items = sorts.map((sort) => ({ label: t(`sort.${sort}`), checked: view?.sort === sort && (!own || view.own_sort), run: () => app.setSort(sort) }));
  if (own) items.unshift({ label: t('sortDefault'), checked: !view?.own_sort, run: () => app.setSort(null) }, 'line');
  return items;
}
