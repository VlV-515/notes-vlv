<script lang="ts">
  import { ChevronLeft, ChevronRight, Copy, Minus, PanelRight, Plus, RotateCcw } from '@lucide/svelte';
  import { app, type Past } from '../lib/app.svelte';
  import type { Change } from '../lib/changes';
  import { compare } from '../lib/editor';
  import { exact, moment, momentAndTime, t } from '../lib/i18n.svelte';

  import { untrack } from 'svelte';

  let { past }: { past: Past } = $props();
  let parent: HTMLElement;
  let slider: HTMLInputElement;

  const last = $derived(past.versions.length);
  const isNow = $derived(past.at === last);
  const time = $derived(isNow ? (app.note?.edited ?? 0) : past.versions[past.at]!.time);

  $effect(() => compare(parent, app.note?.id ?? '', past.text, past.now, t('textOf')));
  $effect(() => slider.focus());

  // Moving through the versions keeps the same list.
  const versions = $derived(past.versions);
  let changes = $state.raw<Record<number, Change>>({});
  let list = $state<HTMLElement>();
  $effect(() => {
    if (!app.changes || !versions) return;
    let here = true;
    untrack(() => {
      changes = {};
      app.tellChanges(past, (at, change) => (changes = { ...changes, [at]: change }), () => here);
    });
    return () => (here = false);
  });
  $effect(() => list?.querySelector(`[data-at="${past.at}"]`)?.scrollIntoView({ block: 'nearest' }));

  const step = (by: number) => app.seeVersion(Math.max(0, Math.min(last, past.at + by)));
  async function copy() {
    const chosen = getSelection()?.toString();
    await navigator.clipboard.writeText(chosen || past.text);
    app.say(t(chosen ? 'copiedPart' : 'copiedVersion'));
  }
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && !app.dialog && (app.past = null)} />

<div class="head">
  <button class="plain back" onclick={() => (app.past = null)}><ChevronLeft size={16} />{t('back')}</button>
  <div class="grow title">
    <p class="small muted">{t('history')}</p>
    <p class="cut" aria-live="polite"><strong>{isNow ? t('now') : exact(time)}</strong></p>
  </div>
  <button class={['square', { on: app.changes }]} aria-label={t('changes')} aria-pressed={app.changes} title={t('changesHint')} onclick={() => (app.changes = !app.changes)}><PanelRight size={17} /></button>
  <button class="square" aria-label={t('copy')} title={t('copyHint')} onclick={copy}><Copy size={16} /></button>
  <button class="primary" disabled={isNow} onclick={() => app.restoreVersion()}><RotateCcw size={16} />{t('restore')}</button>
</div>
<div class="middle">
  <div class="text" bind:this={parent}></div>
  {#if app.changes}
    <aside aria-labelledby="changes-title">
      <h2 id="changes-title" class="small muted">{t('changes')}</h2>
      <ol bind:this={list}>
        {#each { length: last + 1 } as _, i (last - i)}
          {const at = $derived(last - i)}
          {const change = $derived(changes[at])}
          <li>
            <button data-at={at} class={{ on: at === past.at }} aria-current={at === past.at} onclick={() => app.seeVersion(at)}>
              <span class="when"><strong class="cut">{at === last ? t('now') : momentAndTime(versions[at]!.time)}</strong>
                {#if change}<span class="count small">
                  {#if change.added}<span class="comes" title={t('linesAdded', { n: change.added })}>+{change.added}</span>{/if}
                  {#if change.removed}<span class="goes" title={t('linesRemoved', { n: change.removed })}>−{change.removed}</span>{/if}
                </span>{/if}
              </span>
              <span class="small muted cut">{#if at === 0}{t('firstVersion')}{:else if change?.gone}<s>{change.words}</s>{:else}{change?.words}{/if}&nbsp;</span>
            </button>
          </li>
        {/each}
      </ol>
    </aside>
  {/if}
</div>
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
  .back { display: flex; align-items: center; gap: 4px; flex: none; }
  .head .back { padding: 0 12px 0 7px; }
  .title { min-width: 0; padding-left: 12px; border-left: 1px solid var(--line); line-height: 1.3; }
  .square.on { background: var(--raised); color: var(--accent-ink); }
  .middle { flex: 1; display: flex; min-height: 0; }
  .text { flex: 1; min-width: 0; overflow: hidden; }
  aside { display: flex; flex-direction: column; flex: none; width: clamp(190px, 24vw, 260px); border-left: 1px solid var(--line); background: var(--panel); }
  h2 { padding: 12px 16px 6px; font-weight: 600; }
  ol { flex: 1; margin: 0; padding: 0 8px 8px; overflow-y: auto; list-style: none; }
  li button { display: block; width: 100%; padding: 7px 9px; border: 1px solid transparent; border-radius: 8px; text-align: left; }
  li button:hover { background: var(--raised); }
  li .on { border-color: var(--accent); background: var(--raised); }
  .when { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .count { display: flex; gap: 6px; flex: none; font-variant-numeric: tabular-nums; font-weight: 600; }
  li .cut { display: block; }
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
