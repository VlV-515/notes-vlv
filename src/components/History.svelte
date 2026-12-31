<script lang="ts">
  import { ChevronDown, ChevronLeft, ChevronUp, Columns2, Copy, Minus, PanelRight, Plus, RotateCcw } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { app, type Past } from '../lib/app.svelte';
  import type { Change } from '../lib/changes';
  import { compare, sideBySide } from '../lib/editor';
  import { exact, momentAndTime, t } from '../lib/i18n.svelte';

  let { past }: { past: Past } = $props();
  let parent: HTMLElement;
  let width = $state(0);
  /** Each column has room to read. */
  const fits = $derived(width >= 560);

  const last = $derived(past.versions.length);
  const isNow = $derived(past.at === last);
  const time = $derived(isNow ? (app.note?.edited ?? 0) : past.versions[past.at]!.time);

  const name = (at: number) => (at === last ? t('now') : momentAndTime(past.versions[at]!.time));
  const pair = $derived(fits ? past.pair : null);

  $effect(() => {
    const id = app.note?.id ?? '';
    if (pair) return sideBySide(parent, id, pair.before, pair.after, [name(pair.from), name(pair.from + 1)]);
    return compare(parent, id, past.text, past.now, t('textOf'));
  });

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
  $effect(() => {
    const chosen = list?.querySelector<HTMLElement>(`[data-at="${past.at}"]`);
    chosen?.scrollIntoView({ block: 'nearest' });
    // The arrows go on from here.
    if (!document.activeElement || document.activeElement === document.body || list?.contains(document.activeElement)) chosen?.focus();
  });

  const step = (by: number) => app.seeVersion(Math.max(0, Math.min(last, past.at + by)));
  /** The newest one is on top. */
  function arrows(event: KeyboardEvent) {
    const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    step(by);
  }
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
  {#if !app.changes}
    <button class="square" aria-label={t('newer')} title={t('newer')} disabled={isNow} onclick={() => step(1)}><ChevronUp size={18} /></button>
    <button class="square" aria-label={t('older')} title={t('older')} disabled={past.at === 0} onclick={() => step(-1)}><ChevronDown size={18} /></button>
  {/if}
  <button class={['square', { on: app.split && fits }]} aria-label={t('sideBySide')} aria-pressed={app.split && fits} title={t(fits ? 'sideBySideHint' : 'sideBySideNarrow')} disabled={!fits} onclick={() => app.setSplit(!app.split)}><Columns2 size={17} /></button>
  <button class={['square', { on: app.changes }]} aria-label={t('changes')} aria-pressed={app.changes} title={t('changesHint')} onclick={() => (app.changes = !app.changes)}><PanelRight size={17} /></button>
  <button class="square" aria-label={t('copy')} title={t('copyHint')} onclick={copy}><Copy size={16} /></button>
  <button class="primary" disabled={isNow} onclick={() => app.restoreVersion()}><RotateCcw size={16} />{t('restore')}</button>
</div>
<div class="middle">
  <div class="read" bind:clientWidth={width}>
    {#if pair}
      <div class="sides small"><strong class="cut">{name(pair.from)}</strong><strong class="cut">{name(pair.from + 1)}</strong></div>
    {:else if !isNow}
      <div class="key small"><span class="comes"><Plus size={13} />{t('comesBack')}</span><span class="goes"><Minus size={13} />{t('goesAway')}</span></div>
    {/if}
    <div class="text" bind:this={parent}></div>
  </div>
  {#if app.changes}
    <aside aria-labelledby="changes-title">
      <h2 id="changes-title" class="small muted">{t('changes')}</h2>
      <ol bind:this={list}>
        {#each { length: last + 1 } as _, i (last - i)}
          {const at = $derived(last - i)}
          {const change = $derived(changes[at])}
          <li>
            <button data-at={at} class={{ on: at === past.at }} aria-current={at === past.at} onclick={() => app.seeVersion(at)} onkeydown={arrows}>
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
  .read { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .text { flex: 1; min-height: 0; overflow: hidden; }
  .key, .sides { flex: none; min-height: 32px; border-bottom: 1px solid var(--line); }
  .key { display: flex; align-items: center; justify-content: center; gap: 16px; }
  .key span { display: flex; align-items: center; gap: 4px; }
  .sides { display: grid; grid-template-columns: 1fr 1fr; align-items: stretch; }
  .sides strong { padding: 7px 24px; }
  .sides strong + strong { border-left: 1px solid var(--line); }
  aside { display: flex; flex-direction: column; flex: none; width: clamp(190px, 24vw, 260px); border-left: 1px solid var(--line); background: var(--panel); }
  h2 { padding: 12px 16px 6px; font-weight: 600; }
  ol { flex: 1; margin: 0; padding: 0 8px 8px; overflow-y: auto; list-style: none; }
  li button { display: block; width: 100%; padding: 7px 9px; border: 1px solid transparent; border-radius: 8px; text-align: left; }
  li button:hover { background: var(--raised); }
  li .on { border-color: var(--accent); background: var(--raised); }
  .when { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .count { display: flex; gap: 6px; flex: none; font-variant-numeric: tabular-nums; font-weight: 600; }
  li .cut { display: block; }
  .comes { color: var(--good); }
  .goes { color: var(--danger); }
</style>
