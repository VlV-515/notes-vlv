<script lang="ts">
  import { ArrowUpRight, CircleArrowDown, FolderSync, History, Info, Lock, Settings, SquarePen, X } from '@lucide/svelte';
  import { version } from '../../package.json';
  import icon from '../../docs/images/app-icon.png';
  import { api, asError } from '../lib/api';
  import { app, type Tab } from '../lib/app.svelte';
  import { errorText, keepText, t } from '../lib/i18n.svelte';
  import { sorts } from '../lib/menus';
  import type { Keep, LoginItem, Page, Shortcut, Sort } from '../lib/types';
  import Flag from './Flag.svelte';
  import Option from './Option.svelte';
  import Segmented from './Segmented.svelte';
  import ShortcutField from './ShortcutField.svelte';
  import Switch from './Switch.svelte';
  import Updates from './Updates.svelte';

  let { tab }: { tab: Tab } = $props();
  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
  const close = () => (app.dialog = null);

  const tabs = $derived([
    { tab: 'general', icon: Settings, label: t('general') },
    { tab: 'history', icon: History, label: t('history') },
    { tab: 'locked', icon: Lock, label: t('lockedNotes') },
    { tab: 'quick', icon: SquarePen, label: t('quickNote') },
    { tab: 'files', icon: FolderSync, label: t('files') },
    { tab: 'updates', icon: CircleArrowDown, label: t('updates') },
    { tab: 'about', icon: Info, label: t('about') },
  ] satisfies { tab: Tab; icon: unknown; label: string }[]);
  const pages = $derived<{ page: Page; label: string }[]>([
    { page: 'project', label: 'GitHub' },
    { page: 'sourceforge', label: 'SourceForge' },
    { page: 'author', label: t('author') },
    { page: 'license', label: t('license') },
  ]);
  const keeps: Keep[] = ['day', 'week', 'two_weeks', 'month'];
  const minutes = [1, 5, 15, 60, 0];
  const vault = $derived(app.view?.vault ?? 'none');
  const usual: Shortcut = { keys: 'control+alt+KeyN', label: '⌃⌥N' };

  let login = $state<LoginItem>('off');
  let failed = $state('');
  $effect(() => void api.loginStatus().then((status) => (login = status)));
  async function setLogin(on: boolean) {
    failed = '';
    try {
      login = await api.setLogin(on);
    } catch (error) {
      failed = errorText(asError(error).code);
    }
  }
  function keep(event: Event & { currentTarget: HTMLSelectElement }) {
    const next = event.currentTarget.value as Keep;
    // It may ask first, and the answer may be no.
    event.currentTarget.value = app.settings.keep;
    app.setKeep(next);
  }
</script>

<dialog class="box" bind:this={dialog} aria-label={t('settings')} oncancel={(event) => { event.preventDefault(); close(); }}>
  <nav aria-label={t('settings')}>
    {#each tabs as one (one.tab)}
      <button aria-current={one.tab === tab ? 'page' : undefined} onclick={() => (app.dialog = { kind: 'settings', tab: one.tab })}><one.icon size={16} /><span class="cut">{one.label}</span></button>
    {/each}
  </nav>
  <div class="side">
    <header><h2>{tabs.find((one) => one.tab === tab)?.label}</h2><button class="square" aria-label={t('close')} title={t('close')} onclick={close}><X size={18} /></button></header>
    <div class="body">
      {#if tab === 'general'}
        <Option title={t('theme')}>
          <Segmented label={t('theme')} value={app.settings.theme} options={(['system', 'dark', 'light'] as const).map((value) => ({ value, label: t(`theme.${value}`) }))} onchange={(theme) => app.set({ theme })} />
        </Option>
        <Option title={t('language')}>
          <Segmented label={t('language')} value={app.settings.language} options={[{ value: 'en', label: 'English' }, { value: 'es', label: 'Español' }]} onchange={(language) => app.set({ language })}>
            {#snippet before(of)}<Flag {of} />{/snippet}
          </Segmented>
        </Option>
        <Option title={t('sortAll')} text={t('sortAllText')} id="sort">
          <select id="sort" class="field" value={app.settings.sort} onchange={(event) => app.set({ sort: event.currentTarget.value as Sort })}>
            {#each sorts as sort (sort)}<option value={sort}>{t(`sort.${sort}`)}</option>{/each}
          </select>
        </Option>
        <Option title={t('cheatsheet')} text={t('cheatsheetText')}><button class="plain" onclick={app.openCheatsheet}>{t('open')}</button></Option>
      {:else if tab === 'history'}
        <Option title={t('keep')} text={t('keepHint')} id="keep">
          <select id="keep" class="field" value={app.settings.keep} onchange={keep}>
            {#each keeps as one (one)}<option value={one}>{keepText(one)}</option>{/each}
          </select>
        </Option>
        <p class="muted">{t('historyText')}</p>
      {:else if tab === 'locked'}
        {#if vault === 'none'}
          <p>{t('noPassword')}</p>
          <button class="primary alone" onclick={() => (app.dialog = { kind: 'vault', mode: 'create' })}>{t('createTitle')}</button>
        {:else}
          <Option title={t('lockAfter')} text={t('lockAfterText')} id="lock-after">
            <select id="lock-after" class="field" value={app.settings.lock_after} onchange={(event) => app.set({ lock_after: Number(event.currentTarget.value) })}>
              {#each minutes as n (n)}<option value={n}>{n === 0 ? t('onlyQuit') : n === 1 ? t('minute') : n === 60 ? t('hour') : t('minutes', { n })}</option>{/each}
            </select>
          </Option>
          <Option title={t('lockedNotes')} text={t(vault === 'open' ? 'areOpen' : 'areClosed')}>
            {#if vault === 'open'}<button class="plain" onclick={() => app.lockNow()}>{t('close')}</button>
            {:else}<button class="plain" onclick={() => (app.dialog = { kind: 'vault', mode: 'open' })}>{t('open')}</button>{/if}
          </Option>
          <Option title={t('password')}><button class="plain" onclick={() => (app.dialog = { kind: 'vault', mode: 'change' })}>{t('changePassword')}</button></Option>
          <Option title={t('recoveryKey')} text={t('recoveryHint')}><button class="plain" onclick={() => (app.dialog = { kind: 'vault', mode: 'recovery' })}>{t('renew')}</button></Option>
        {/if}
      {:else if tab === 'quick'}
        <Option title={t('quickShortcut')} text={t('quickText')}>
          {#if app.settings.shortcut}<ShortcutField label={t('quickShortcut')} value={app.settings.shortcut.label} onchange={(shortcut) => app.set({ shortcut })} />{/if}
          <Switch label={t('quickShortcut')} on={!!app.settings.shortcut} onchange={(on) => app.set({ shortcut: on ? usual : null })} />
        </Option>
        <Option title={t('menuBar')} text={t('menuBarText')}><Switch label={t('menuBar')} on={app.settings.menu_bar} onchange={(menu_bar) => app.set({ menu_bar })} /></Option>
        <Option title={t('login')} text={login === 'approval' ? t('loginApproval') : ''}><Switch label={t('login')} on={login !== 'off'} onchange={setLogin} /></Option>
        {#if failed}<p class="bad small" role="alert">{failed}</p>{/if}
      {:else if tab === 'files'}
        <Option title={t('exportAction')} text={t('exportText')}><button class="plain" onclick={() => app.export({ kind: 'all' })}>{t('export')}</button></Option>
        <Option title={t('importAction')} text={t('importText')}><button class="plain" onclick={() => app.import()}>{t('import')}</button></Option>
      {:else if tab === 'updates'}
        <Updates />
      {:else}
        <div class="about">
          <img src={icon} width="100" height="100" alt="" />
          <h2>Notes vlv</h2>
          <p class="muted">{t('version')} {version}</p>
          <p class="tagline">{t('tagline')}</p>
          <div class="pages">
            {#each pages as one (one.page)}
              <button onclick={() => app.openPage(one.page)}>{one.label}<ArrowUpRight size={15} /></button>
            {/each}
          </div>
          <p class="small muted">{t('by')}</p>
        </div>
      {/if}
      {#if app.error}<p class="bad small" role="alert">{errorText(app.error.code)}</p>{/if}
    </div>
  </div>
</dialog>

<style>
  dialog { width: 720px; height: 490px; padding: 0; overflow: hidden; }
  dialog[open] { display: grid; grid-template-columns: 208px 1fr; }
  nav { display: flex; flex-direction: column; gap: 2px; padding: 16px 10px; border-right: 1px solid var(--line); background: var(--bg); overflow-y: auto; }
  nav button { display: flex; align-items: center; gap: 10px; flex: none; height: 34px; padding: 0 10px; }
  nav button:hover { background: var(--raised); }
  nav button[aria-current] { background: var(--accent); color: var(--on-accent); font-weight: 600; }
  .side { display: flex; flex-direction: column; overflow: hidden; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 14px 14px 4px 24px; }
  .body { flex: 1; overflow-y: auto; padding: 0 24px 16px; }
  .alone { margin-top: 14px; }
  .bad { color: var(--danger); }
  .about { display: flex; flex-direction: column; align-items: center; text-align: center; }
  .tagline { margin: 6px 0 12px; color: var(--strong); }
  .pages { width: 100%; margin-bottom: 10px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; flex: none; }
  .pages button { display: flex; align-items: center; justify-content: space-between; width: 100%; height: 36px; padding: 0 14px; border-radius: 0; }
  .pages button + button { border-top: 1px solid var(--line); }
  .pages button:hover { background: var(--raised); }
  .pages button:focus-visible { outline-offset: -2px; }
</style>
