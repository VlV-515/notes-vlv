<script lang="ts">
  import { Check, Copy } from '@lucide/svelte';
  import { api, asError } from '../lib/api';
  import { app, type VaultMode } from '../lib/app.svelte';
  import { errorText, t } from '../lib/i18n.svelte';
  import Password from './Password.svelte';

  let { mode, then }: { mode: VaultMode; then?: () => unknown } = $props();
  let dialog: HTMLDialogElement;
  let secret = $state('');
  let password = $state('');
  let again = $state('');
  let error = $state({ where: '', text: '' });
  let busy = $state(false);
  /** Shown once. */
  let recovery = $state('');
  let copied = $state(false);
  $effect(() => dialog.showModal());

  const fresh = $derived(mode === 'create' || mode === 'change' || mode === 'reset');
  const wrong = (where: string) => (error.where === where ? error.text : '');
  const clean = () => (error = { where: '', text: '' });
  const texts = $derived({
    open: { title: t('openTitle'), text: t('openText'), action: t('open') },
    create: { title: t('createTitle'), text: t('createText'), action: t('continue') },
    change: { title: t('changePassword'), text: t('changeText'), action: t('change') },
    reset: { title: t('resetTitle'), text: t('resetText'), action: t('change') },
    recovery: { title: t('renewRecovery'), text: t('renewText'), action: t('create') },
  }[mode]);

  function close() {
    app.dialog = null;
  }
  async function done() {
    // Closing takes it away.
    const next = then;
    close();
    await next?.();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (fresh && [...password].length < 8) return void (error = { where: 'password', text: errorText('short') });
    if (fresh && password !== again) return void (error = { where: 'again', text: t('notSame') });
    busy = true;
    try {
      if (mode === 'create') await app.unlock(async () => (recovery = await api.createPassword(password)));
      else if (mode === 'recovery') recovery = await api.renewRecovery(secret);
      else {
        await app.unlock(() => (mode === 'open' ? api.openVault(secret) : api.changePassword(secret, password)));
        if (mode !== 'open') app.say(t('passwordChanged'));
        await done();
      }
    } catch (failure) {
      const { code } = asError(failure);
      const text = code === 'password' && mode === 'reset' ? t('wrongRecovery') : errorText(code);
      error = { where: mode === 'create' ? 'password' : 'secret', text };
      document.getElementById(mode === 'create' ? 'vault-password' : 'vault-secret')?.focus();
    } finally {
      busy = false;
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(recovery);
    copied = true;
  }
</script>

<dialog class="box" bind:this={dialog} aria-labelledby="vault-title" oncancel={(event) => { event.preventDefault(); if (!recovery) close(); }}>
  {#if recovery}
    <h2 id="vault-title">{t('recoveryTitle')}</h2>
    <p>{t('recoveryText')}</p>
    <p class="key">{recovery}</p>
    <div class="buttons">
      <button type="button" class="plain icon" onclick={copy}>{#if copied}<Check size={16} />{t('copied')}{:else}<Copy size={16} />{t('copy')}{/if}</button>
      <button type="button" class="primary" onclick={done}>{t('recoveryDone')}</button>
    </div>
  {:else}
    <form onsubmit={submit}>
      <h2 id="vault-title">{texts.title}</h2>
      <p>{texts.text}</p>
      {#if mode !== 'create'}
        <Password id="vault-secret" label={mode === 'reset' ? t('recoveryKey') : fresh ? t('currentPassword') : t('password')} bind:value={secret} autofocus text={mode === 'reset'} error={wrong('secret')} oninput={clean} />
      {/if}
      {#if fresh}
        <Password id="vault-password" label={mode === 'create' ? t('password') : t('newPassword')} bind:value={password} autofocus={mode === 'create'} fresh error={wrong('password')} oninput={clean} />
        <Password id="vault-again" label={t('passwordAgain')} bind:value={again} fresh error={wrong('again')} oninput={clean} />
      {/if}
      {#if mode === 'open'}<button type="button" class="text" onclick={() => (app.dialog = { kind: 'vault', mode: 'reset', then })}>{t('forgot')}</button>{/if}
      <div class="buttons">
        <button type="button" class="plain" onclick={close}>{t('cancel')}</button>
        <button class="primary" disabled={busy || (mode !== 'create' && !secret) || (fresh && !password)}>{texts.action}</button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  h2 + p { margin-top: 8px; }
  .key { margin-top: 16px; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); color: var(--strong); font: 16px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; text-align: center; -webkit-user-select: text; user-select: text; }
  .icon { display: flex; align-items: center; gap: 8px; }
  .text { margin-top: 8px; padding: 4px 0; color: var(--accent-ink); font-weight: 600; }
</style>
