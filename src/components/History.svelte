<script lang="ts">
  import { ChevronLeft, ChevronRight, Copy, Minus, Plus, RotateCcw } from '@lucide/svelte';
  import { app, type Past } from '../lib/app.svelte';
  import { compare } from '../lib/editor';
  import { exact, moment, t } from '../lib/i18n.svelte';

  let { past }: { past: Past } = $props();
  let parent: HTMLElement;
  let slider: HTMLInputElement;

  const last = $derived(past.versions.length);
  const isNow = $derived(past.at === last);
  const time = $derived(isNow ? (app.note?.edited ?? 0) : past.versions[past.at]!.time);

  $effect(() => compare(parent, app.note?.id ?? '', past.text, past.now, t('textOf')));
  $effect(() => slider.focus());

  const step = (by: number) => app.seeVersion(Math.max(0, Math.min(last, past.at + by)));
  async function copy() {
    const chosen = getSelection()?.toString();
    await navigator.clipboard.writeText(chosen || past.text);
    app.say(t(chosen ? 'copiedPart' : 'copiedVersion'));
  }
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && !app.dialog && (app.past = null)} />

<div class="head">
  <button class="plain" onclick={() => (app.past = null)}>{t('back')}</button>
  <p class="grow cut" aria-live="polite"><strong>{isNow ? t('now') : exact(time)}</strong></p>
  <button class="square" aria-label={t('copy')} title={t('copyHint')} onclick={copy}><Copy size={16} /></button>
  <button class="primary" disabled={isNow} onclick={() => app.restoreVersion()}><RotateCcw size={16} />{t('restore')}</button>
</div>
<div class="text" bind:this={parent}></div>
<div class="strip">
  <div class="line">
    <button class="square" aria-label={t('older')} title={t('older')} disabled={past.at === 0} onclick={() => step(-1)}><ChevronLeft size={18} /></button>
    <div class="track">
      <input bind:this={slider} type="range" min="0" max={last} step="1" value={past.at} aria-label={t('history')} aria-valuetext={isNow ? t('now') : exact(time)} oninput={(event) => app.seeVersion(Number(event.currentTarget.value))} />
      {#if last <= 60}<div class="ticks" aria-hidden="true">{#each { length: last + 1 } as _, i (i)}<i class={{ on: i === past.at }}></i>{/each}</div>{/if}
    </div>
    <button class="square" aria-label={t('newer')} title={t('newer')} disabled={isNow} onclick={() => step(1)}><ChevronRight size={18} /></button>
  </div>
  <div class="ends small muted">
    <span>{moment(past.versions[0]!.time)}</span>
    {#if !isNow}<span class="key"><span class="comes"><Plus size={13} />{t('comesBack')}</span><span class="goes"><Minus size={13} />{t('goesAway')}</span></span>{/if}
    <span>{t('now')}</span>
  </div>
</div>

<style>
  .head { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 14px; border-bottom: 1px solid var(--line); background: var(--panel); }
  .head .plain, .head .primary { height: 32px; padding: 0 12px; }
  .primary { display: flex; align-items: center; gap: 8px; }
  strong { color: var(--strong); }
  .text { flex: 1; overflow: hidden; }
  .strip { padding: 10px 14px 12px; border-top: 1px solid var(--line); background: var(--panel); }
  .line { display: flex; align-items: center; gap: 6px; }
  .track { flex: 1; }
  input { display: block; width: 100%; margin: 0; accent-color: var(--accent); cursor: pointer; }
  .ticks { display: flex; justify-content: space-between; padding: 3px 7px 0; }
  .ticks i { width: 2px; height: 5px; border-radius: 1px; background: var(--muted); }
  .ticks .on { background: var(--accent); height: 7px; }
  .ends { display: flex; justify-content: space-between; gap: 12px; padding: 4px 38px 0; }
  .key, .key span { display: flex; align-items: center; gap: 4px; }
  .key { gap: 16px; }
  .comes { color: var(--good); }
  .goes { color: var(--danger); }
</style>
