<script lang="ts">
  import { NotebookPen, TriangleAlert, X } from '@lucide/svelte';
  import Ask from './components/Ask.svelte';
  import Chosen from './components/Chosen.svelte';
  import Export from './components/Export.svelte';
  import FolderDialog from './components/FolderDialog.svelte';
  import Import from './components/Import.svelte';
  import Menu, { type MenuAt } from './components/Menu.svelte';
  import NotePane from './components/NotePane.svelte';
  import Settings from './components/Settings.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Vault from './components/Vault.svelte';
  import { api } from './lib/api';
  import { app } from './lib/app.svelte';
  import type { NoteEditor } from './lib/editor';
  import { errorText, t } from './lib/i18n.svelte';
  import { newFolder } from './lib/menus';
  import type { MenuEvent } from './lib/types';

  let menu = $state.raw<MenuAt | null>(null);
  let editor = $state.raw<NoteEditor>();
  let searchField = $state<HTMLInputElement>();

  // Not in an animation frame: a hidden window has none.
  app.start().finally(() => setTimeout(() => api.ready()));
  api.on('menu', onMenu);
  api.on('changed', app.changedElsewhere);
  api.on('open-note', (id) => app.refresh().then(() => app.reveal(id)));
  api.on('vault-closed', app.vaultClosed);
  api.on('update-changed', app.loadUpdate);

  function onMenu(event: MenuEvent) {
    if (event === 'quit') return void app.quit();
    // A dialog waits for an answer first.
    if ((app.dialog || menu || app.broken) && event !== 'undo' && event !== 'redo') return;
    if (app.past && (event === 'undo' || event === 'redo')) return;
    const { note } = app;
    const chosen = app.chosen.length ? app.chosen : note ? [note.id] : [];
    const field = document.activeElement instanceof HTMLInputElement;
    ({
      about: () => (app.dialog = { kind: 'settings', tab: 'about' }),
      settings: () => (app.dialog = { kind: 'settings', tab: 'general' }),
      'new-note': () => app.create(),
      'new-folder': () => newFolder(),
      duplicate: () => note && !note.deleted && !note.closed && app.duplicate(chosen),
      history: () => app.openHistory(),
      import: () => app.import(),
      export: () => app.export(chosen.length ? { kind: 'notes', ids: chosen } : undefined),
      print: () => chosen.length && app.print({ kind: 'notes', ids: chosen }),
      'lock-now': () => app.lockNow(),
      cheatsheet: () => app.openCheatsheet(),
      updates: () => (app.dialog = { kind: 'settings', tab: 'updates' }),
      undo: () => (field ? document.execCommand('undo') : editor?.undo()),
      redo: () => (field ? document.execCommand('redo') : editor?.redo()),
      search: () => { searchField?.focus(); searchField?.select(); },
      code: () => (app.code = !app.code),
    })[event]();
  }

  function undo() {
    const work = app.toast?.undo;
    app.toast = null;
    work?.();
  }

  $effect(() => {
    const light = matchMedia('(prefers-color-scheme: light)');
    light.addEventListener('change', app.systemThemeChanged);
    return () => light.removeEventListener('change', app.systemThemeChanged);
  });
</script>

<svelte:window onpointerdown={app.here} onkeydown={app.here} onblur={() => app.flush()} onpagehide={() => app.flush()} oncontextmenu={(event) => !(event.target as HTMLElement).closest('.cm-content, input, .key') && event.preventDefault()} />

{#if app.broken}
  <main class="message" data-tauri-drag-region>
    <TriangleAlert size={34} />
    <h1>{t('brokenTitle')}</h1>
    <p>{errorText(app.broken.code)}</p>
    <p class="small muted detail">{app.broken.detail}</p>
    <button class="primary" onclick={() => app.start()}>{t('retry')}</button>
  </main>
{:else if app.view}
  <div class="window">
    <Sidebar bind:menu bind:searchField />
    <main>
      <div class={['pane', { hidden: app.many }]}><NotePane bind:menu bind:editor /></div>
      {#if app.many}
        <div class="pane"><Chosen bind:menu /></div>
      {:else if !app.note}
        <div class="message pane" data-tauri-drag-region>
          <NotebookPen size={34} />
          <p>{t('nothingOpen')}</p>
          <button class="primary" onclick={() => app.create()}>{t('newNote')}</button>
        </div>
      {/if}
    </main>
  </div>
{/if}

<div class="notices">
  {#if app.error}
    <div class="notice bad" role="alert">
      <TriangleAlert size={17} /><span class="grow">{errorText(app.error.code)}</span>
      {#if app.unsaved}<button class="text" onclick={() => app.flush()}>{t('retry')}</button>{/if}
      <button class="square" aria-label={t('close')} title={t('close')} onclick={() => (app.error = null)}><X size={16} /></button>
    </div>
  {/if}
  {#if app.toast}
    <div class="notice" role="status">
      <span class="grow">{app.toast.text}</span>
      {#if app.toast.undo}<button class="text" onclick={undo}>{t('undo')}</button>{/if}
    </div>
  {/if}
</div>

{#if app.dialog?.kind === 'ask'}<Ask question={app.dialog.question} />
{:else if app.dialog?.kind === 'folder'}<FolderDialog {...app.dialog} />
{:else if app.dialog?.kind === 'settings'}<Settings tab={app.dialog.tab} />
{:else if app.dialog?.kind === 'export'}<Export scope={app.dialog.scope} />
{:else if app.dialog?.kind === 'import'}<Import name={app.dialog.name} info={app.dialog.info} />
{:else if app.dialog?.kind === 'vault'}{#key app.dialog}<Vault mode={app.dialog.mode} then={app.dialog.then} />{/key}{/if}
{#key menu}{#if menu}<Menu {menu} onclose={() => (menu = null)} />{/if}{/key}

<style>
  .window { display: grid; grid-template-columns: 310px 1fr; height: 100%; }
  main { position: relative; height: 100%; overflow: hidden; }
  .pane { height: 100%; }
  .hidden { display: none; }
  .message { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 32px; text-align: center; }
  .message > :global(svg) { color: var(--accent-ink); }
  .message h1 { font-size: 21px; color: var(--strong); }
  .detail { max-width: 60ch; overflow-wrap: anywhere; -webkit-user-select: text; user-select: text; }
  .message .primary { margin-top: 8px; }
  .notices { position: fixed; right: 20px; bottom: 44px; display: grid; gap: 8px; width: min(380px, calc(100vw - 40px)); pointer-events: none; }
  .notice { display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 6px 8px 6px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--raised); color: var(--strong); box-shadow: 0 10px 30px #00000045; pointer-events: auto; }
  .bad { border-color: var(--danger); }
  .bad > :global(svg) { color: var(--danger); }
  .text { height: 32px; padding: 0 10px; color: var(--accent-ink); font-weight: 600; }
  .text:hover { background: var(--panel); }
  @media (max-width: 1000px) { .window { grid-template-columns: 270px 1fr; } }
</style>
