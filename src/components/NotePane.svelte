<script lang="ts">
  import { Bold, Code, Ellipsis, Eye, Heading, History as HistoryIcon, Italic, Link, List, ListChecks, ListOrdered, Plus, Quote } from '@lucide/svelte';
  import { api } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { COMMANDS } from '../lib/complete';
  import { type Format, NoteEditor } from '../lib/editor';
  import { moment, t } from '../lib/i18n.svelte';
  import { insertIcons, noteMenu } from '../lib/menus';
  import History from './History.svelte';
  import LockPane from './LockPane.svelte';
  import { type MenuAt, under } from './Menu.svelte';

  let { menu = $bindable(), editor = $bindable() }: { menu: MenuAt | null; editor: NoteEditor | undefined } = $props();
  let parent: HTMLElement;
  let picker: HTMLInputElement;

  const buttons = [
    { name: 'heading', icon: Heading }, { name: 'bold', icon: Bold, keys: '⌘B' }, { name: 'italic', icon: Italic, keys: '⌘I' },
    { name: 'bullets', icon: List }, { name: 'numbers', icon: ListOrdered }, { name: 'tasks', icon: ListChecks, keys: '⇧⌘L' },
    { name: 'quote', icon: Quote }, { name: 'link', icon: Link, keys: '⌘K' },
  ] satisfies { name: Format; icon: unknown; keys?: string }[];
  const views = [{ code: true, icon: Code, name: 'codeView' }, { code: false, icon: Eye, name: 'formatView' }] as const;

  const closed = $derived(!!app.note?.closed);
  const id = $derived(app.note && !app.note.closed ? app.note.id : null);
  const deleted = $derived(!!app.note?.deleted);
  const look = $derived({ code: app.code, readOnly: deleted, label: t('textOf'), empty: t('write') });
  const words = $derived(app.text.match(/[\p{L}\p{N}]+(?:['’._-][\p{L}\p{N}]+)*/gu)?.length ?? 0);

  $effect(() => {
    const made = new NoteEditor({
      parent,
      onwrite: (id, text) => app.write(id, text),
      onopen: (target) => app.follow(target),
      onimage: (note, file) => app.addImage(note, file),
      onpick: () => picker.click(),
      titles: (search) => api.titles(search),
      tags: () => app.view?.tags ?? [],
    }, look0());
    editor = made;
    app.forget = (ids) => made.forget(ids);
    app.steps = (id) => made.steps(id);
    app.replaceText = (text) => made.replace(text);
    app.focusNote = made.focus;
    return () => made.destroy();
  });
  // Read once, so that a new look does not make another editor.
  const look0 = () => ({ code: false, readOnly: false, label: '', empty: '' });
  $effect(() => editor?.look(look));
  $effect(() => {
    // Only when another note opens: its text changes here with each key.
    const next = id;
    editor?.open(next, next ? (app.note?.text ?? '') : '', next ? app.note?.steps : null);
  });

  function more(event: MouseEvent) {
    if (!app.note) return;
    const at = under(event.currentTarget);
    menu = { ...at, label: t('more'), items: noteMenu([app.note], (items, label) => (menu = { ...at, items, label })) };
  }
  function insert(event: MouseEvent) {
    const offered = COMMANDS.filter(({ name }) => name in insertIcons);
    // The menu gives the cursor back when it is gone.
    const items = offered.map(({ name, hint }) => ({ label: t(`insert.${name}`), icon: insertIcons[name], note: hint, run: () => setTimeout(() => editor?.insert(name)) }));
    menu = { ...under(event.currentTarget), label: t('insert'), items };
  }
  async function linkedHere(event: MouseEvent) {
    const { left, top } = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const notes = await app.linked();
    menu = { x: left, y: top - 14 - notes.length * 34, label: t('linkedHere'), items: notes.map(({ id, title }) => ({ label: title || t('untitled'), run: () => app.reveal(id) })) };
  }
  function pick() {
    editor?.addPictures([...(picker.files ?? [])]);
    picker.value = '';
  }
</script>

<section class={{ hidden: !app.note }}>
  {#if app.past}
    <History past={app.past} />
  {:else}
    <div class="tools" data-tauri-drag-region>
      {#if deleted}
        <p class="small muted">{t('isDeleted')}</p>
        <span class="grow" data-tauri-drag-region></span>
        <button class="primary" onclick={() => app.note && app.restore([app.note.id])}>{t('restore')}</button>
      {:else if !closed}
        {#each buttons as { name, icon: Icon, keys } (name)}
          <button class="square" aria-label={t(name)} title={keys ? `${t(name)} (${keys})` : t(name)} onmousedown={(event) => event.preventDefault()} onclick={() => editor?.format(name)}><Icon size={17} /></button>
        {/each}
        <button class="square" aria-haspopup="dialog" aria-label={t('insert')} title="{t('insert')} (/)" onclick={insert}><Plus size={18} /></button>
      {/if}
      {#if !deleted}<span class="grow" data-tauri-drag-region></span>{/if}
      {#if !closed}
        {#if !deleted}<button class="square" aria-label={t('history')} title="{t('history')} (⇧⌘H)" onclick={() => app.openHistory()}><HistoryIcon size={17} /></button>{/if}
        <div class="views" role="group" aria-label={t('view')}>
          {#each views as { code, icon: Icon, name } (name)}
            <button aria-pressed={app.code === code} aria-label={t(name)} title="{t(name)} (⌘E)" onclick={() => (app.code = code)}><Icon size={16} /></button>
          {/each}
        </div>
      {/if}
      <button class="square" aria-haspopup="dialog" aria-label={t('more')} title={t('more')} onclick={more}><Ellipsis size={18} /></button>
    </div>
  {/if}
  {#if closed}<LockPane />{/if}
  <div class={['text', { hidden: closed || app.past }]} bind:this={parent}></div>
  {#if app.note && !app.past}
    <p class="status">
      <span>{t('edited', { date: moment(app.note.edited) })}</span>
      {#if !closed}<span title={t(app.text.length === 1 ? 'letter' : 'letters', { n: app.text.length })}>{t(words === 1 ? 'word' : 'words', { n: words })}</span>{/if}
      {#if app.note.linked}<button aria-haspopup="dialog" onclick={linkedHere}>{t(app.note.linked === 1 ? 'linkedOne' : 'linkedMany', { n: app.note.linked })}</button>{/if}
    </p>
  {/if}
  <input bind:this={picker} class="hidden" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/heic" multiple tabindex="-1" aria-hidden="true" onchange={pick} />
</section>

<style>
  section { display: flex; flex-direction: column; height: 100%; }
  .hidden { display: none; }
  .tools { display: flex; align-items: center; gap: 2px; min-height: 56px; padding: 0 14px; border-bottom: 1px solid var(--line); }
  .views { display: flex; margin: 0 6px; padding: 3px; gap: 2px; border-radius: 9px; background: var(--raised); }
  .views button { display: grid; place-items: center; width: 32px; height: 26px; border-radius: 7px; }
  .views button[aria-pressed='true'] { background: var(--accent); color: var(--on-accent); }
  .text { flex: 1; overflow: hidden; }
  .status { display: flex; gap: 16px; padding: 6px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted); }
  .status button { border-radius: 4px; color: var(--accent-ink); }
  .status button:hover { text-decoration: underline; }
  @media (max-width: 900px) { .tools { padding: 0 8px; } }
</style>
