<script lang="ts">
  import { ArrowUpRight, X } from '@lucide/svelte';
  import { version } from '../../package.json';
  import icon from '../../docs/images/app-icon.png';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { sorts } from '../lib/menus';
  import type { Page, Sort } from '../lib/types';
  import Flag from './Flag.svelte';
  import Segmented from './Segmented.svelte';

  let { tab }: { tab: 'general' | 'about' } = $props();
  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
  const close = () => (app.dialog = null);
  const links = $derived<{ page: Page; label: string }[]>([
    { page: 'project', label: 'GitHub' },
    { page: 'sourceforge', label: 'SourceForge' },
    { page: 'author', label: t('author') },
    { page: 'license', label: t('license') },
  ]);
</script>

<dialog class="box" bind:this={dialog} aria-label={t('settings')} oncancel={(event) => { event.preventDefault(); close(); }}>
  <header>
    <Segmented label={t('settings')} value={tab} options={[{ value: 'general', label: t('general') }, { value: 'about', label: t('about') }]} onchange={(tab) => (app.dialog = { kind: 'settings', tab })} />
    <button class="square" aria-label={t('close')} title={t('close')} onclick={close}><X size={18} /></button>
  </header>
  {#if tab === 'general'}
    <div class="option">
      <span>{t('theme')}</span>
      <Segmented label={t('theme')} value={app.settings.theme} options={(['system', 'dark', 'light'] as const).map((value) => ({ value, label: t(`theme.${value}`) }))} onchange={(theme) => app.set({ theme })} />
    </div>
    <div class="option">
      <span>{t('language')}</span>
      <Segmented label={t('language')} value={app.settings.language} options={[{ value: 'en', label: 'English' }, { value: 'es', label: 'Español' }]} onchange={(language) => app.set({ language })}>
        {#snippet before(of)}<Flag {of} />{/snippet}
      </Segmented>
    </div>
    <div class="option">
      <label for="sort">{t('sortAll')}<span class="small muted">{t('sortAllText')}</span></label>
      <select id="sort" class="field" value={app.settings.sort} onchange={(event) => app.set({ sort: event.currentTarget.value as Sort })}>
        {#each sorts as sort (sort)}<option value={sort}>{t(`sort.${sort}`)}</option>{/each}
      </select>
    </div>
  {:else}
    <div class="about">
      <img src={icon} width="116" height="116" alt="" />
      <h2>Notes vlv</h2>
      <p class="muted">{t('version')} {version}</p>
      <p class="tagline">{t('tagline')}</p>
      <div class="links">
        {#each links as link (link.page)}
          <button onclick={() => app.openPage(link.page)}>{link.label}<ArrowUpRight size={15} /></button>
        {/each}
      </div>
      <p class="small muted">{t('by')}</p>
    </div>
  {/if}
</dialog>

<style>
  dialog { width: 520px; }
  header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
  .option { display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 60px; }
  .option + .option { border-top: 1px solid var(--line); }
  .option > :first-child { color: var(--strong); font-weight: 600; }
  label .small { display: block; font-weight: 400; }
  select { width: 190px; cursor: pointer; }
  .about { display: flex; flex-direction: column; align-items: center; text-align: center; }
  .tagline { margin: 12px 0 18px; color: var(--strong); }
  .links { width: 100%; margin-bottom: 18px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .links button { display: flex; align-items: center; justify-content: space-between; width: 100%; height: 40px; padding: 0 14px; border-radius: 0; }
  .links button + button { border-top: 1px solid var(--line); }
  .links button:hover { background: var(--raised); }
  .links button:focus-visible { outline-offset: -2px; }
</style>
