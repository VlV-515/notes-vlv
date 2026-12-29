<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { asError } from '../lib/api';
  import { inside, tree } from '../lib/folders';
  import { errorText, t } from '../lib/i18n.svelte';
  import type { Folder } from '../lib/types';

  let { folder, parent, then }: { folder: Folder | null; parent: string | null; then?: (id: string) => unknown } = $props();
  let dialog: HTMLDialogElement;
  // The dialog is made again for each folder.
  // svelte-ignore state_referenced_locally
  let name = $state(folder?.name ?? '');
  // svelte-ignore state_referenced_locally
  let within = $state(folder ? (folder.parent ?? '') : (parent ?? ''));
  let error = $state('');
  $effect(() => dialog.showModal());

  const folders = $derived(app.view?.folders ?? []);
  const own = $derived(folder ? inside(folders, folder.id) : []);
  const places = $derived(tree(folders).filter(({ folder }) => !own.includes(folder.id)));
  const close = () => (app.dialog = null);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    try {
      await app.saveFolder(folder, name, within || null, then);
    } catch (failure) {
      error = errorText(asError(failure).code);
    }
  }
</script>

<dialog class="box" bind:this={dialog} aria-labelledby="folder-title" oncancel={(event) => { event.preventDefault(); close(); }}>
  <form onsubmit={save}>
    <h2 id="folder-title">{folder ? t('editFolder') : t('newFolder')}</h2>
    <label for="folder-name">{t('name')}</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input id="folder-name" class="field" autofocus autocomplete="off" maxlength="80" bind:value={name} aria-invalid={!!error} aria-describedby="folder-error" oninput={() => (error = '')} />
    <p id="folder-error" class="error small" role="alert">{error}</p>
    <label for="folder-parent">{t('within')}</label>
    <select id="folder-parent" class="field" bind:value={within}>
      <option value="">{t('noParent')}</option>
      {#each places as { folder, depth } (folder.id)}<option value={folder.id}>{'   '.repeat(depth)}{folder.name}</option>{/each}
    </select>
    <div class="buttons">
      {#if folder}<button type="button" class="plain bad" onclick={() => app.removeFolder(folder)}>{t('deleteFolder')}</button><span class="grow"></span>{/if}
      <button type="button" class="plain" onclick={close}>{t('cancel')}</button>
      <button class="primary" disabled={!name.trim()}>{folder ? t('save') : t('create')}</button>
    </div>
  </form>
</dialog>

<style>
  label { display: block; margin: 16px 0 6px; font-weight: 600; }
  .error { color: var(--danger); }
  .error:empty { display: none; }
  .bad { color: var(--danger); }
  select { cursor: pointer; }
</style>
