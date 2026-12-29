<script lang="ts">
  import { Bold, Code, Ellipsis, Eye, Heading, Italic, Link, List, ListChecks, ListOrdered, Quote } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { type Format, NoteEditor } from '../lib/editor';
  import { moment, t } from '../lib/i18n.svelte';
  import { noteMenu } from '../lib/menus';
  import { type MenuAt, under } from './Menu.svelte';

  let { menu = $bindable(), editor = $bindable() }: { menu: MenuAt | null; editor: NoteEditor | undefined } = $props();
  let parent: HTMLElement;

  const buttons = [
    { name: 'heading', icon: Heading }, { name: 'bold', icon: Bold, keys: '⌘B' }, { name: 'italic', icon: Italic, keys: '⌘I' },
    { name: 'bullets', icon: List }, { name: 'numbers', icon: ListOrdered }, { name: 'tasks', icon: ListChecks, keys: '⇧⌘L' },
    { name: 'quote', icon: Quote }, { name: 'link', icon: Link, keys: '⌘K' },
  ] satisfies { name: Format; icon: unknown; keys?: string }[];

  const id = $derived(app.note?.id ?? null);
  const deleted = $derived(!!app.note?.deleted);
  const look = $derived({ code: app.code, readOnly: deleted, label: t('textOf'), empty: t('write') });

  $effect(() => {
    const made = new NoteEditor({ parent, onwrite: (id, text) => app.write(id, text), onlink: (address) => app.openLink(address) }, look0());
    editor = made;
    app.forget = (ids) => made.forget(ids);
    app.focusNote = made.focus;
    return () => made.destroy();
  });
  // Read once, so that a new look does not make another editor.
  const look0 = () => ({ code: false, readOnly: false, label: '', empty: '' });
  $effect(() => editor?.look(look));
  $effect(() => {
    // Only when another note opens: its text changes here with each key.
    const next = id;
    editor?.open(next, next ? (app.note?.text ?? '') : '');
  });

  function more(event: MouseEvent) {
    if (!app.note) return;
    const at = under(event.currentTarget);
    menu = { ...at, label: t('more'), items: noteMenu([app.note], (items, label) => (menu = { ...at, items, label })) };
  }
</script>

<section class={{ hidden: !app.note }}>
  <div class="tools" data-tauri-drag-region>
    {#if deleted}
      <p class="grow small muted">{t('isDeleted')}</p>
      <button class="primary" onclick={() => id && app.restore([id])}>{t('restore')}</button>
    {:else}
      {#each buttons as { name, icon: Icon, keys } (name)}
        <button class="square" aria-label={t(name)} title={keys ? `${t(name)} (${keys})` : t(name)} onmousedown={(event) => event.preventDefault()} onclick={() => editor?.format(name)}><Icon size={17} /></button>
      {/each}
      <span class="grow" data-tauri-drag-region></span>
    {/if}
    <div class="views" role="group" aria-label={t('view')}>
      <button aria-pressed={!app.code} title="{t('format')} (⌘E)" onclick={() => (app.code = false)}><Eye size={15} />{t('format')}</button>
      <button aria-pressed={app.code} title="{t('code')} (⌘E)" onclick={() => (app.code = true)}><Code size={15} />{t('code')}</button>
    </div>
    <button class="square" aria-haspopup="dialog" aria-label={t('more')} title={t('more')} onclick={more}><Ellipsis size={18} /></button>
  </div>
  <div class="text" bind:this={parent}></div>
  <p class="status">{app.note ? t('edited', { date: moment(app.note.edited) }) : ''}</p>
</section>

<style>
  section { display: flex; flex-direction: column; height: 100%; }
  .hidden { display: none; }
  .tools { display: flex; align-items: center; gap: 2px; min-height: 56px; padding: 0 14px; border-bottom: 1px solid var(--line); }
  .views { display: flex; margin: 0 8px; padding: 3px; gap: 2px; border-radius: 9px; background: var(--raised); }
  .views button { display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 7px; font-size: 13px; white-space: nowrap; }
  .views button[aria-pressed='true'] { background: var(--accent); color: var(--on-accent); font-weight: 600; }
  .text { flex: 1; overflow: hidden; }
  .status { padding: 6px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted); }

  .text :global(.cm-editor) { height: 100%; font-size: 15px; outline: none; }
  .text :global(.cm-scroller) { font-family: inherit; line-height: 1.65; overflow-y: auto; }
  .text :global(.cm-content) { max-width: 760px; margin: 0 auto; padding: 32px 40px 45vh; caret-color: var(--accent); -webkit-user-select: text; user-select: text; cursor: text; }
  .text :global(.cm-line) { padding: 0; overflow-wrap: anywhere; }
  .text :global(.cm-placeholder) { color: var(--muted); }
  .text :global(::selection) { background: color-mix(in srgb, var(--accent) 32%, transparent); }
  .text :global(.cm-code .cm-content) { font: 13.5px/1.75 ui-monospace, SFMono-Regular, Menlo, monospace; }
  .text :global(.cm-h1) { font-size: 1.75em; line-height: 1.35; letter-spacing: -0.01em; }
  .text :global(.cm-h2) { font-size: 1.3em; line-height: 1.5; padding-top: 0.35em; }
  .text :global(.cm-h3) { font-size: 1.12em; }
  .text :global(.cm-quote) { padding: 0 14px; background: var(--panel); font-style: italic; }
  .text :global(.cm-fence), .text :global(.cm-table) { padding: 0 14px; background: var(--panel); font: 13px/1.7 ui-monospace, SFMono-Regular, Menlo, monospace; }
  .text :global(.cm-link) { color: var(--accent-ink); text-decoration: underline; text-underline-offset: 3px; }
  .text :global(.cm-bullet) { display: inline-block; width: 0.6em; color: var(--accent-ink); font-weight: 700; }
  .text :global(.cm-rule) { display: inline-block; width: 100%; height: 1px; vertical-align: middle; background: var(--line); }
  .text :global(.cm-box) { display: inline-block; position: relative; width: 17px; height: 17px; margin-right: 3px; vertical-align: -3px; border: 1.5px solid var(--muted); border-radius: 5px; cursor: pointer; }
  .text :global(.cm-box[aria-checked='true']) { background: var(--accent); border-color: var(--accent); }
  .text :global(.cm-box[aria-checked='true'])::after { content: ''; position: absolute; left: 4px; top: 0.5px; width: 4px; height: 8px; border: solid var(--on-accent); border-width: 0 2px 2px 0; rotate: 42deg; }
  @media (max-width: 900px) {
    .views button { font-size: 0; gap: 0; }
    .tools { padding: 0 8px; }
  }
</style>
