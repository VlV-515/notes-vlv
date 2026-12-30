<script lang="ts">
  import { X } from '@lucide/svelte';
  import { api, asError } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { tree } from '../lib/folders';
  import { errorText, t } from '../lib/i18n.svelte';
  import type { Scope } from '../lib/types';
  import Option from './Option.svelte';
  import Segmented from './Segmented.svelte';
  import Switch from './Switch.svelte';

  let { scope }: { scope: Scope } = $props();
  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
  const close = () => (app.dialog = null);

  // The dialog is made again each time.
  // svelte-ignore state_referenced_locally
  let where = $state<string>(scope.kind === 'folder' ? scope.ids : scope.kind);
  let format = $state<'file' | 'markdown' | 'pdf'>('file');
  let history = $state(true);
  let images = $state(true);
  let locked = $state(false);
  let busy = $state(false);
  let error = $state('');

  const ids = $derived(scope.kind === 'notes' ? scope.ids : []);
  const chosen = $derived<Scope>(where === 'all' ? { kind: 'all' } : where === 'notes' ? { kind: 'notes', ids } : { kind: 'folder', ids: where });
  const rows = $derived(ids.map((id) => app.rows.find((row) => row.id === id) ?? (app.note?.id === id ? app.note : null)));
  const some = $derived(where === 'notes' ? rows.some((row) => row?.locked) : (app.view?.locked ?? 0) > 0);
  /** Outside of the file of the app, a locked note is a text like any other. */
  const closed = $derived(format !== 'file' && locked && some && app.view?.vault !== 'open');
  const name = $derived(where === 'notes' && rows.length === 1 ? rows[0]?.title || t('untitled') : (app.view?.folders.find((folder) => folder.id === where)?.name ?? 'Notes vlv'));

  async function run() {
    if (closed) {
      const back = { kind: 'export', scope } as const;
      return void (app.dialog = { kind: 'vault', mode: 'open', then: () => (app.dialog = back) });
    }
    if (format === 'pdf') return void app.print(chosen, locked, true);
    busy = true;
    error = '';
    try {
      await app.flush();
      const what = { scope: chosen, history, images, locked };
      const count = await (format === 'file' ? api.exportFile(what, name) : api.exportMarkdown(what, name));
      if (count === null) return;
      close();
      app.say(count === 1 ? t('exportedOne') : t('exportedMany', { n: count }));
    } catch (failure) {
      error = errorText(asError(failure).code);
    } finally {
      busy = false;
    }
  }
</script>

<dialog class="box" bind:this={dialog} aria-labelledby="export-title" oncancel={(event) => { event.preventDefault(); close(); }}>
  <header><h2 id="export-title">{t('exportAction')}</h2><button class="square" aria-label={t('close')} title={t('close')} onclick={close}><X size={18} /></button></header>
  <Option title={t('what')} id="export-where">
    <select id="export-where" class="field" bind:value={where}>
      {#if ids.length}<option value="notes">{ids.length === 1 ? t('thisNote') : t('chosenMany', { n: ids.length })}</option>{/if}
      <option value="all">{t('all')}</option>
      {#each tree(app.view?.folders ?? []) as { folder, depth } (folder.id)}<option value={folder.id}>{'   '.repeat(depth)}{folder.name}</option>{/each}
    </select>
  </Option>
  <Option title={t('formatFile')} text={t(`format.${format}`)}>
    <Segmented label={t('formatFile')} value={format} options={[{ value: 'file', label: t('complete') }, { value: 'markdown', label: 'Markdown' }, { value: 'pdf', label: 'PDF' }]} onchange={(value) => (format = value)} />
  </Option>
  {#if format === 'file'}<Option title={t('history')} text={t('exportHistory')}><Switch label={t('history')} on={history} onchange={(on) => (history = on)} /></Option>{/if}
  {#if format !== 'pdf'}<Option title={t('images')}><Switch label={t('images')} on={images} onchange={(on) => (images = on)} /></Option>{/if}
  {#if some}<Option title={t('lockedNotes')} text={t(format === 'file' ? 'exportLocked' : 'exportOpen')}><Switch label={t('lockedNotes')} on={locked} onchange={(on) => (locked = on)} /></Option>{/if}
  <p class="error small" role="alert">{error}</p>
  <div class="buttons">
    <button class="plain" onclick={close}>{t('cancel')}</button>
    <button class="primary" disabled={busy} onclick={run}>{t(closed ? 'openFirst' : format === 'pdf' ? 'print' : 'exportAction')}</button>
  </div>
</dialog>

<style>
  dialog { width: 540px; }
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .error { color: var(--danger); }
  .error:not(:empty) { margin-top: 10px; }
</style>
