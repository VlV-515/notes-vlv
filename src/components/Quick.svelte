<script lang="ts">
  import { ArrowUpRight, X } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { api, asError } from '../lib/api';
  import { NoteEditor } from '../lib/editor';
  import { errorText, language, t } from '../lib/i18n.svelte';
  import type { Settings } from '../lib/types';

  /** The note does not exist until something is written. */
  let id: string | null = null;
  let text = '';
  let saved = '';
  let timer = 0;
  let saving: Promise<void> = Promise.resolve();
  let error = $state('');
  let empty = $state(true);
  let parent: HTMLElement;
  let picker: HTMLInputElement;
  let editor: NoteEditor;

  const look = () => ({ code: false, readOnly: false, label: t('quickNote'), empty: t('quickEmpty') });
  const failed = (failure: unknown) => (error = errorText(asError(failure).code));
  function show({ theme, language: code }: Settings) {
    language.current = code;
    document.documentElement.lang = code;
    const system = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme === 'system' ? system : theme;
    editor.look(look());
  }

  function save(): Promise<void> {
    clearTimeout(timer);
    saving = saving.then(async () => {
      if (text === saved) return;
      try {
        const writing = text;
        try {
          await api.saveNote((id ??= await api.createNote({ kind: 'all' })), writing, null);
        } catch (failure) {
          if (!['deleted', 'missing'].includes(asError(failure).code)) throw failure;
          // Deleted in the window: what is written goes on in another one.
          await api.saveNote((id = await api.createNote({ kind: 'all' })), writing, null);
        }
        saved = writing;
        error = '';
      } catch (failure) {
        failed(failure);
      }
    });
    return saving;
  }
  /** Saves, and leaves the panel ready for another note. */
  async function finish(): Promise<string | null> {
    await save();
    if (text !== saved) return null;
    // An image that did not come in may have left a note where nothing was written.
    const done = id && (await api.discardEmpty(id).catch(() => false)) ? null : id;
    [id, text, saved, empty, error] = [null, '', '', true, ''];
    editor.forget(['quick']);
    editor.open('quick', '');
    return done;
  }
  async function close() {
    await finish();
    // What cannot be saved stays in sight.
    if (text === saved) await api.hideQuick();
  }
  async function open() {
    const done = await finish();
    if (done) await api.openInMain(done);
  }

  /** The same note changed in the window. */
  async function changed(note: string) {
    if (note !== id || text !== saved) return;
    const now = await api.note(note).catch(() => null);
    if (!now || now.closed || note !== id || text !== saved || now.text === text) return;
    saved = now.text;
    editor.replace(now.text);
  }

  async function addImage(file: File): Promise<string | null> {
    try {
      id ??= await api.createNote({ kind: 'all' });
      return await api.addImage(id, await file.arrayBuffer());
    } catch (failure) {
      failed(failure);
      return null;
    }
  }

  onMount(() => {
    editor = new NoteEditor({
      parent,
      onwrite: (_, next) => {
        text = next;
        empty = !next.trim();
        clearTimeout(timer);
        timer = window.setTimeout(save, 250);
      },
      onopen: ({ kind, to }) => { if (kind === 'link') api.openLink(to).catch(failed); },
      onimage: (_, file) => addImage(file),
      onpick: () => picker.click(),
      titles: (search) => api.titles(search),
      tags: () => [],
      imagesOf: () => id ?? '',
    }, look());
    editor.open('quick', '');
    const shown = async () => {
      show(await api.settings());
      editor.focus();
    };
    shown();
    api.on('quick-shown', shown);
    api.on('quick-close', close);
    api.on('quick-save', () => save().then(() => api.quickSaved(text === saved)));
    api.on('changed', changed);
  });

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.defaultPrevented) close();
    else if (event.metaKey && event.key === 'Enter') open();
    else if (event.metaKey && event.key === 'w') close();
    else return;
    event.preventDefault();
  }
</script>

<svelte:window onblur={save} {onkeydown} oncontextmenu={(event) => !(event.target as HTMLElement).closest('.cm-content') && event.preventDefault()} />

<main>
  <header data-tauri-drag-region>
    <button class="square" aria-label={t('close')} title="{t('close')} (Esc)" onclick={close}><X size={16} /></button>
    <span class="grow small muted" data-tauri-drag-region>{t('quickNote')}</span>
    <button class="open small" disabled={empty} title="⌘⏎" onclick={open}>{t('openInNotes')}<ArrowUpRight size={14} /></button>
  </header>
  <div class="text" bind:this={parent}></div>
  {#if error}<p class="small" role="alert">{error}</p>{/if}
  <input bind:this={picker} hidden type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/heic" multiple onchange={() => { editor.addPictures([...(picker.files ?? [])]); picker.value = ''; }} />
</main>

<style>
  :global(html.quick), :global(html.quick body) { background: transparent; }
  main { display: flex; flex-direction: column; height: 100%; border: 1px solid var(--line); border-radius: 14px; background: var(--bg); overflow: hidden; }
  header { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-bottom: 1px solid var(--line); background: var(--panel); }
  .open { display: flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; color: var(--accent-ink); font-weight: 600; }
  .open:hover:not(:disabled) { background: var(--raised); }
  .text { flex: 1; overflow: hidden; }
  .text :global(.cm-editor.cm-note .cm-content) { padding: 14px 18px 30px; }
  p { padding: 6px 14px; color: var(--danger); }
</style>
