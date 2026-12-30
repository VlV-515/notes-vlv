<script lang="ts">
  import { api, asError } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { errorText, exact, keepText, t } from '../lib/i18n.svelte';
  import type { Conflict, Info } from '../lib/types';
  import Option from './Option.svelte';
  import Password from './Password.svelte';
  import Switch from './Switch.svelte';

  let { name, info }: { name: string; info: Info } = $props();
  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
  let history = $state(true);
  let old = $state(true);
  // The dialog is made again for each file.
  // svelte-ignore state_referenced_locally
  let locked = $state(info.locked > 0);
  let conflict = $state<Conflict>('both');
  let password = $state('');
  let busy = $state(false);
  let error = $state('');

  const all = $derived(info.notes > 0 && info.notes === info.locked);
  const has = $derived(
    [
      t(info.notes === 1 ? 'countNote' : 'countNotes', { n: info.notes }),
      info.folders && t(info.folders === 1 ? 'countFolder' : 'countFolders', { n: info.folders }),
      info.images && t(info.images === 1 ? 'countImage' : 'countImages', { n: info.images }),
    ].filter(Boolean).join(' · '),
  );
  /** To join them with the ones here, those have to be open. */
  const closed = $derived(locked && info.locked > 0 && app.view?.vault === 'closed');

  function close() {
    api.cancelImport();
    app.dialog = null;
  }
  async function run() {
    if (closed) {
      const back = { kind: 'import', name, info } as const;
      return void (app.dialog = { kind: 'vault', mode: 'open', then: () => (app.dialog = back) });
    }
    busy = true;
    error = '';
    try {
      const count = await api.runImport({ history, old, locked, conflict, password: password || null });
      app.dialog = null;
      await app.imported();
      app.say(count === 0 ? t('importedNone') : count === 1 ? t('importedOne') : t('importedMany', { n: count }));
    } catch (failure) {
      error = errorText(asError(failure).code);
    } finally {
      busy = false;
    }
  }
</script>

<dialog class="box" bind:this={dialog} aria-labelledby="import-title" oncancel={(event) => { event.preventDefault(); close(); }}>
  <h2 id="import-title">{t('importTitle', { name })}</h2>
  <p>{has}</p>
  <p class="small muted">{t('madeOn', { date: exact(info.made) })}</p>
  {#if info.versions}
    <Option title={t('history')} text={t(info.versions === 1 ? 'countVersion' : 'countVersions', { n: info.versions })}><Switch label={t('history')} on={history} onchange={(on) => (history = on)} /></Option>
    {#if info.old && history}
      <Option title={t('oldVersions', { n: info.old })} text={t('oldVersionsText', { keep: keepText(app.settings.keep) })}><Switch label={t('oldVersions', { n: info.old })} on={old} onchange={(on) => (old = on)} /></Option>
    {/if}
  {/if}
  {#if info.locked}
    <Option title={t('lockedNotes')} text={t(info.locked === 1 ? 'countNote' : 'countNotes', { n: info.locked })}><Switch label={t('lockedNotes')} on={locked} onchange={(on) => (locked = on)} /></Option>
  {/if}
  {#if info.existing}
    <Option title={t('existing', { n: info.existing })} text={t(`conflict.${conflict}Text`)} id="conflict">
      <select id="conflict" class="field" bind:value={conflict}>
        {#each ['both', 'replace', 'skip'] as const as one (one)}<option value={one}>{t(`conflict.${one}`)}</option>{/each}
      </select>
    </Option>
  {/if}
  {#if info.password && locked && !closed}
    <Password id="file-password" label={t('filePassword')} bind:value={password} oninput={() => (error = '')} />
  {/if}
  <p class="error small" role="alert">{error}</p>
  <div class="buttons">
    <button class="plain" onclick={close}>{t('cancel')}</button>
    <button class="primary" disabled={busy || (info.password && locked && !closed && !password) || (all && !locked)} onclick={run}>{closed ? t('openFirst') : t('importAction')}</button>
  </div>
</dialog>

<style>
  dialog { width: 540px; }
  h2 { overflow-wrap: anywhere; }
  h2 + p { margin-top: 6px; color: var(--strong); }
  .muted { margin-bottom: 6px; }
  .error { color: var(--danger); }
  .error:not(:empty) { margin-top: 10px; }
</style>
