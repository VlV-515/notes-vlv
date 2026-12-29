<script lang="ts">
  import { Lock } from '@lucide/svelte';
  import { api, asError } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { errorText, t } from '../lib/i18n.svelte';
  import Password from './Password.svelte';

  let secret = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !secret) return;
    busy = true;
    try {
      await app.unlock(() => api.openVault(secret));
      setTimeout(() => app.focusNote());
    } catch (failure) {
      error = errorText(asError(failure).code);
      document.getElementById('pane-secret')?.focus();
    } finally {
      busy = false;
    }
  }
</script>

<div class="pane">
  <Lock size={34} />
  <h2>{app.note?.title || t('untitled')}</h2>
  <p>{t('isLocked')}</p>
  <form onsubmit={submit}>
    <Password id="pane-secret" label={t('password')} bind:value={secret} {error} oninput={() => (error = '')} />
    <button class="primary" disabled={busy || !secret}>{t('open')}</button>
    <button type="button" class="text" onclick={() => (app.dialog = { kind: 'vault', mode: 'reset' })}>{t('forgot')}</button>
  </form>
</div>

<style>
  .pane { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; flex: 1; padding: 24px; text-align: center; overflow-y: auto; }
  .pane > :global(svg) { color: var(--accent-ink); }
  h2 { max-width: 100%; font-size: 20px; color: var(--strong); overflow-wrap: anywhere; }
  form { display: flex; flex-direction: column; width: min(300px, 100%); }
  .primary { margin-top: 12px; }
  .text { margin-top: 8px; padding: 4px; color: var(--accent-ink); font-weight: 600; text-align: center; }
</style>
