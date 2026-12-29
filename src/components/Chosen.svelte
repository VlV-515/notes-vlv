<script lang="ts">
  import { ListChecks } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { noteMenu } from '../lib/menus';
  import type { Item, MenuAt } from './Menu.svelte';
  import { under } from './Menu.svelte';

  let { menu = $bindable() }: { menu: MenuAt | null } = $props();
  let box: HTMLElement;
  const rows = $derived(app.rows.filter((row) => app.chosen.includes(row.id)));
  const text = $derived(rows.length === 0 ? t('chosenNone') : rows.length === 1 ? t('chosenOne') : t('chosenMany', { n: rows.length }));
  const items = $derived(rows.length ? noteMenu(rows, (items, label) => (menu = { ...under(box), items, label })).filter((item): item is Item => item !== 'line') : []);
</script>

<section data-tauri-drag-region>
  <ListChecks size={34} />
  <h2 aria-live="polite">{text}</h2>
  <div class="actions" bind:this={box}>
    {#each items as { label, icon: Icon, danger, run } (label)}
      <button class={['plain', danger && 'bad']} onclick={run}>{#if Icon}<Icon size={16} />{/if}{label}</button>
    {/each}
  </div>
</section>

<style>
  section { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; height: 100%; padding: 24px; text-align: center; }
  section > :global(svg) { color: var(--accent-ink); }
  h2 { font-size: 19px; color: var(--strong); }
  .actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .actions button { display: flex; align-items: center; gap: 8px; }
  .bad { color: var(--danger); }
</style>
