<script lang="ts">
  import { ArrowUpDown, ChevronDown, CircleArrowDown, Folder, GripVertical, Hash, ListChecks, Lock, LockOpen, NotebookText, Pin, Search, Settings, SquarePen, Trash2, X } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { moment, t } from '../lib/i18n.svelte';
  import { noteMenu, placeMenu, sortMenu } from '../lib/menus';
  import type { Row } from '../lib/types';
  import { type MenuAt, under } from './Menu.svelte';

  let { menu = $bindable(), searchField = $bindable() }: { menu: MenuAt | null; searchField: HTMLInputElement | undefined } = $props();
  let list: HTMLElement;
  let dragged = $state<Row | null>(null);
  let target = $state<{ id: string; after: boolean } | null>(null);

  const folder = $derived.by(() => {
    const { place } = app;
    return place.kind === 'folder' ? app.view?.folders.find((one) => one.id === place.id) : undefined;
  });
  const tag = $derived.by(() => {
    const { place } = app;
    return place.kind === 'tag' ? (app.view?.tags.find((one) => one.id === place.id)?.name ?? place.id) : null;
  });
  const placeName = $derived(app.place.kind === 'deleted' ? t('deleted') : (tag ?? folder?.name ?? t('all')));
  const PlaceIcon = $derived(app.place.kind === 'deleted' ? Trash2 : tag !== null ? Hash : folder ? Folder : NotebookText);
  const groups = $derived.by(() => {
    const pinned = app.rows.filter((row) => row.pinned);
    const rest = app.rows.filter((row) => !row.pinned);
    return pinned.length ? [{ name: t('pinned'), rows: pinned }, { name: t('notes'), rows: rest }] : [{ name: '', rows: rest }];
  });
  const empty = $derived(
    app.search.trim() ? t('emptySearch', { text: app.search.trim() }) : app.place.kind === 'deleted' ? t('emptyDeleted') : tag !== null ? t('emptyTag') : folder ? t('emptyFolder') : t('emptyAll'),
  );

  const isOpen = (row: Row) => row.id === app.note?.id && !app.many;
  const isChosen = (row: Row) => app.chosen.includes(row.id);
  /** The one that Tab reaches. */
  const reachable = $derived((app.rows.find((row) => row.id === app.note?.id) ?? app.rows[0])?.id);

  function click(event: MouseEvent, row: Row) {
    if (event.shiftKey) app.chooseUntil(row.id);
    else if (event.metaKey || app.choosing) app.toggle(row.id);
    else {
      app.chosen = [];
      app.open(row.id);
    }
  }

  function key(event: KeyboardEvent, row: Row) {
    const at = app.rows.findIndex((one) => one.id === row.id);
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (by && event.altKey) {
      event.preventDefault();
      app.step(row.id, by as 1 | -1).then(() => focusRow(row.id));
    } else if (by) {
      event.preventDefault();
      const next = app.rows[at + by];
      if (!next) return;
      if (event.shiftKey) app.chooseUntil(next.id);
      else if (!app.choosing) { app.chosen = []; app.open(next.id); }
      focusRow(next.id);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (app.choosing) app.toggle(row.id);
      else if (row.id === app.note?.id) app.focusNote();
      else app.open(row.id);
    } else if ((event.key === 'Backspace' || event.key === 'Delete') && !row.deleted) {
      event.preventDefault();
      app.remove(app.chosen.length ? app.chosen : [row.id]);
    } else if (event.key === 'a' && event.metaKey) {
      event.preventDefault();
      app.chosen = app.rows.map((one) => one.id);
    }
  }
  const focusRow = (id: string) => list.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus();

  function context(event: MouseEvent, row: Row) {
    event.preventDefault();
    const at = { x: event.clientX, y: event.clientY };
    const rows = app.chosen.includes(row.id) ? app.rows.filter((one) => app.chosen.includes(one.id)) : [row];
    menu = { ...at, label: t('more'), items: noteMenu(rows, (items, label) => (menu = { ...at, items, label })) };
  }

  function over(event: DragEvent, row: Row) {
    if (!dragged || dragged.pinned !== row.pinned) return;
    event.preventDefault();
    const { top, height } = (event.currentTarget as HTMLElement).getBoundingClientRect();
    target = dragged.id === row.id ? null : { id: row.id, after: event.clientY > top + height / 2 };
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    if (dragged && target) app.reorder(dragged.id, target.id, target.after);
    dragged = target = null;
  }
</script>

<aside>
  <div class="lights" data-tauri-drag-region></div>
  <div class="top">
    <label class="find">
      <Search size={15} />
      <input bind:this={searchField} type="text" autocomplete="off" spellcheck="false" placeholder={t('search')} aria-label={t('search')} value={app.search}
        oninput={(event) => app.look(event.currentTarget.value)} onkeydown={(event) => event.key === 'Escape' && app.look('')} />
      {#if app.search}<button class="clear" aria-label={t('clear')} title={t('clear')} onclick={() => { app.look(''); searchField?.focus(); }}><X size={14} /></button>{/if}
    </label>
    <button class="square gold" aria-label={t('newNote')} title="{t('newNote')} (⌘N)" onclick={() => app.create()}><SquarePen size={17} /></button>
  </div>
  <div class="where">
    <button class="place" aria-haspopup="dialog" onclick={(event) => (menu = { ...under(event.currentTarget), items: placeMenu(), label: t('folders') })}>
      <PlaceIcon size={16} /><span class="cut">{placeName}</span><ChevronDown size={14} />
    </button>
    <span class="grow"></span>
    <button class="square" aria-pressed={app.choosing} aria-label={t('choose')} title={t('choose')} disabled={!app.rows.length} onclick={() => (app.choosing ? app.stopChoosing() : (app.choosing = true))}><ListChecks size={16} /></button>
    {#if app.place.kind !== 'deleted'}
      <button class="square" aria-haspopup="dialog" aria-label="{t('sort')}: {t(`sort.${app.view?.sort ?? 'edited'}`)}" title="{t('sort')}: {t(`sort.${app.view?.sort ?? 'edited'}`)}" onclick={(event) => (menu = { ...under(event.currentTarget), items: sortMenu(), label: t('sort') })}><ArrowUpDown size={16} /></button>
    {/if}
  </div>
  {#if app.many}
    <div class="choose small">
      <button class="text" onclick={() => app.chooseAll()}>{app.chosen.length === app.rows.length ? t('chooseNone') : t('chooseAll')}</button>
      <button class="text" onclick={() => app.stopChoosing()}>{t('done')}</button>
    </div>
  {:else if app.byHand && app.rows.length > 1}
    <p class="hint small">{t('sortHint')}</p>
  {/if}

  <div class="list" role="listbox" aria-label={placeName} aria-multiselectable="true" tabindex="-1" bind:this={list}>
    {#each groups as group (group.name)}
      {#if group.name && group.rows.length}<p class="label" role="presentation">{group.name}</p>{/if}
      {#each group.rows as row (row.id)}
        <div
          class={['note', {
            open: isOpen(row), chosen: isChosen(row), lifted: dragged?.id === row.id,
            before: target?.id === row.id && !target.after, after: target?.id === row.id && target.after,
          }]}
          role="option" aria-selected={isOpen(row) || isChosen(row)} tabindex={row.id === reachable || app.many ? 0 : -1} data-id={row.id}
          draggable={app.byHand} title={app.byHand ? t('drag') : undefined}
          onclick={(event) => click(event, row)} onkeydown={(event) => key(event, row)} oncontextmenu={(event) => context(event, row)}
          ondragstart={(event) => { dragged = row; event.dataTransfer?.setData('text/plain', row.title); }}
          ondragover={(event) => over(event, row)} ondrop={drop} ondragend={() => (dragged = target = null)}
        >
          {#if app.choosing}<span class="tick" aria-hidden="true"></span>{/if}
          <span class="words">
            <span class="title"><span class="cut">{row.title || t('untitled')}</span>{#if row.pinned}<Pin size={12} />{/if}{#if row.locked}<Lock size={12} />{/if}</span>
            <span class="cut small muted">{moment(row.edited)} · {row.preview || t(row.locked ? 'lockedPreview' : 'noText')}</span>
          </span>
          {#if app.byHand && !app.many}<span class="grip"><GripVertical size={15} /></span>{/if}
        </div>
      {/each}
    {/each}
    {#if app.view && !app.rows.length}<p class="empty muted">{empty}</p>{/if}
  </div>

  <div class="foot">
    <button class="square" aria-label={t('deleted')} title={t('deleted')} aria-pressed={app.place.kind === 'deleted'} onclick={() => app.go(app.place.kind === 'deleted' ? { kind: 'all' } : { kind: 'deleted' })}><Trash2 size={17} /></button>
    <button class="square" aria-label={t('settings')} title="{t('settings')} (⌘,)" onclick={() => (app.dialog = { kind: 'settings', tab: 'general' })}><Settings size={17} /></button>
    {#if app.view?.vault === 'open' && app.view.locked}<button class="square" aria-label={t('lockNow')} title="{t('lockNow')} (⌃⌘L)" onclick={() => app.lockNow()}><LockOpen size={17} /></button>{/if}
    <span class="grow"></span>
    {#if app.update.version}<button class="text" onclick={() => (app.dialog = { kind: 'settings', tab: 'updates' })}><CircleArrowDown size={16} />{t('update')}</button>{/if}
    {#if app.place.kind === 'deleted' && app.rows.length}
      <button class="text bad" onclick={() => app.erase(app.rows.map((row) => row.id))}>{t('eraseAll')}</button>
    {/if}
  </div>
</aside>

<style>
  aside { display: flex; flex-direction: column; height: 100%; background: var(--panel); border-right: 1px solid var(--line); overflow: hidden; }
  .lights { flex: none; height: 46px; }
  .top { display: flex; gap: 8px; padding: 0 12px; }
  .find { display: flex; align-items: center; gap: 8px; flex: 1; height: 32px; padding: 0 10px; border-radius: 9px; background: var(--raised); color: var(--muted); }
  .find:focus-within { outline: 2px solid var(--accent); }
  .find input { flex: 1; border: 0; background: none; outline: 0; color: var(--strong); }
  .find input::placeholder { color: var(--muted); opacity: 1; }
  .clear { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; }
  .clear:hover { color: var(--strong); }
  .where { display: flex; align-items: center; padding: 8px 12px 2px; }
  .where .square[aria-pressed='true'], .foot .square[aria-pressed='true'] { color: var(--accent-ink); background: var(--raised); }
  .place { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px; color: var(--strong); font-weight: 600; }
  .place:hover { background: var(--raised); }
  .choose { display: flex; justify-content: space-between; padding: 4px 12px; }
  .text { display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; color: var(--accent-ink); font-weight: 600; }
  .text:hover { background: var(--raised); }
  .bad { color: var(--danger); }
  .hint { padding: 2px 20px; color: var(--muted); }
  .list { flex: 1; overflow-y: auto; padding: 4px 10px 12px; outline: none; }
  .label { padding: 12px 10px 5px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .note { position: relative; display: flex; align-items: center; gap: 10px; padding: 8px 10px; margin-bottom: 2px; border-radius: 10px; cursor: pointer; }
  .note:hover, .chosen { background: var(--raised); }
  .note:focus-visible { outline-offset: -2px; }
  .open { background: var(--raised); box-shadow: inset 0 0 0 1.5px var(--accent); }
  .words { display: grid; flex: 1; }
  .title { display: flex; align-items: center; gap: 6px; color: var(--strong); font-weight: 600; }
  .title :global(svg) { color: var(--accent-ink); }
  .tick { width: 18px; height: 18px; flex: none; border-radius: 50%; border: 1.5px solid var(--muted); }
  .chosen .tick { border: 5.5px solid var(--accent); }
  .grip { color: var(--muted); opacity: 0; }
  .note:hover .grip, .note:focus-visible .grip { opacity: 1; }
  .lifted { opacity: 0.45; }
  .before::before, .after::before { content: ''; position: absolute; left: 6px; right: 6px; height: 2px; border-radius: 1px; background: var(--accent); }
  .before::before { top: -2px; }
  .after::before { bottom: -2px; }
  .empty { padding: 32px 16px; text-align: center; overflow-wrap: anywhere; }
  .foot { display: flex; align-items: center; gap: 4px; padding: 8px 12px; border-top: 1px solid var(--line); }
</style>
