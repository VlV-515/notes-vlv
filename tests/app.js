// Runs inside the window of the real app. `scripts/test-app.mjs` starts it and reads what it reports.
// PART is written before this text.
(async () => {
  const { invoke } = window.__TAURI_INTERNALS__;
  const report = (text, last = false) => invoke('report', { text, last });
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const all = (selector) => [...document.querySelectorAll(selector)];
  async function until(what, test) {
    for (const end = Date.now() + 5000; Date.now() < end; await pause(30)) {
      const value = await test();
      if (value) return value;
    }
    throw new Error(`waited for: ${what}\n${(document.querySelector('dialog[open]') ?? document.body).innerText.slice(0, 600)}`);
  }
  async function check(name, run) {
    try {
      await run();
      await report(`✓ ${name}`);
    } catch (error) {
      await report(`✗ ${name}\n    ${error?.message ?? JSON.stringify(error)}`);
    }
  }
  const equal = (got, wanted) => {
    if (JSON.stringify(got) !== JSON.stringify(wanted)) throw new Error(`got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
  };
  /** Clicks what is really at that point, so anything on top makes it fail. */
  async function click(target, options = {}) {
    const element = typeof target === 'string' ? await until(target, () => named(target)) : target;
    element.scrollIntoView({ block: 'nearest' });
    const { left, top, width, height } = element.getBoundingClientRect();
    const [clientX, clientY] = [left + width / 2, top + height / 2];
    const hit = document.elementFromPoint(clientX, clientY);
    if (!element.contains(hit)) throw new Error(`something covers ${element.outerHTML.slice(0, 120)}: ${hit?.outerHTML.slice(0, 120)}`);
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) hit.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, ...options }));
    await pause(60);
  }
  /** A button by its name, the ones of an open dialog first. */
  const named = (name) => {
    const inside = all('dialog[open]').at(-1) ?? document;
    return [...inside.querySelectorAll('button')].find((one) => one.offsetParent !== null && (one.getAttribute('aria-label') ?? one.querySelector('.cut')?.textContent ?? one.textContent).trim() === name);
  };
  const titles = () => all('.note .title').map((one) => one.textContent.trim());
  const row = (title) => all('.note').find((one) => one.querySelector('.title').textContent.trim() === title);
  const text = () => document.querySelector('.cm-content').innerText.replaceAll('\u200b', '');
  const type = async (words) => {
    document.querySelector('.cm-content').focus();
    document.execCommand('insertText', false, words);
    await pause(60);
  };
  /** One key at a time, as a person does: a line break is Enter. */
  const keys = async (words) => {
    document.querySelector('.cm-content').focus();
    for (const key of words) {
      if (key === '\n') document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
      else document.execCommand('insertText', false, key);
      await pause(8);
    }
  };
  const fill = (selector, value) => {
    const field = document.querySelector(selector);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  /** What the open note says on disk. */
  const saved = async (title) => {
    const note = (await stored()).find((one) => one.title === title);
    return note ? (await invoke('note', { id: note.id })).text : null;
  };
  const menu = (event) => invoke('plugin:event|emit', { event: 'menu', payload: event });
  const stored = async () => (await invoke('view', { place: { kind: 'all' }, search: '' })).notes;

  await until('the notes', () => titles().length);

  if (PART === 1) {
    await check('the notes open with their format', async () => {
      equal([titles()[0], document.querySelectorAll('.cm-box').length], ['Trip to Oaxaca', 3]);
      if (text().includes('**') || !text().includes('November')) throw new Error(text());
    });
    await check('code shows the signs, from the button and from the menu', async () => {
      await click('Code view');
      await until('signs', () => text().includes('**November**'));
      await menu('code');
      await until('format', () => !text().includes('**'));
    });
    await check('a new note saves what is written', async () => {
      await click('New note');
      await until('an empty note', () => row('New note'));
      await type('# Canción');
      await until('the title', () => row('Canción'));
      await until('the text on disk', async () => (await stored()).some((note) => note.title === 'Canción'));
    });
    await check('undo comes back to a note after opening another', async () => {
      await click(row('Garden ideas'));
      await until('the other note', () => text().includes('Lavender'));
      await click(row('Canción'));
      await until('the note', () => text().includes('Canción'));
      await menu('undo');
      await until('the text undone', () => !text().includes('Canción'));
      await menu('redo');
      await until('the text again', () => text().includes('Canción'));
    });
    await check('a new note without text goes away', async () => {
      const before = (await stored()).length;
      await menu('new-note');
      await until('an empty note', () => row('New note'));
      await click(row('Canción'));
      await until('the empty one gone', () => !row('New note'));
      equal((await stored()).length, before);
    });
    await check('search ignores accents and looks inside', async () => {
      const field = document.querySelector('.find input');
      const look = (words) => { field.value = words; field.dispatchEvent(new Event('input', { bubbles: true })); };
      look('cancion');
      await until('one note', () => titles().join() === 'Canción');
      look('lavender');
      await until('another', () => titles().join() === 'Garden ideas');
      look('');
      await until('every note', () => titles().length === 7);
    });
    await check('a folder is created with its notes', async () => {
      await click('All notes');
      await click('New folder');
      const field = await until('the name', () => document.querySelector('#folder-name'));
      field.value = 'Work';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await pause(50);
      await click('Create');
      await until('the folder', () => named('Work') && !titles().length);
      await click(all('.top .square')[0]);
      await type('# Plan');
      await until('the note', () => row('Plan'));
      await click('Work');
      await click('All notes');
      await until('every note', () => titles().length === 8);
    });
    await check('the order by hand can be changed by dragging', async () => {
      await click(all('.where .square')[1]);
      await click('Custom order');
      await until('notes to drag', () => document.querySelector('.note[draggable=true]'));
      const from = titles();
      const [moved, target] = [row(from[2]), row(from[4])];
      const data = new DataTransfer();
      const { bottom, left } = target.getBoundingClientRect();
      moved.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
      await pause(30);
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: left + 5, clientY: bottom - 3, dataTransfer: data }));
      await pause(30);
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
      const wanted = [from[0], from[1], from[3], from[4], from[2], ...from.slice(5)];
      await until('the new order', () => titles().join() === wanted.join());
      equal((await stored()).map((note) => note.title), wanted);
    });
    await check('several notes are deleted, and undo brings them back', async () => {
      await click('Select notes');
      await click(row('Plan'));
      await click(row('Pizza dough'));
      await click('Delete');
      await until('two less', () => titles().length === 6);
      await click('Undo');
      await until('all of them', () => titles().length === 8);
    });
    await check('deleting forever asks first', async () => {
      await click(row('Plan'));
      await until('the note', () => text().includes('Plan'));
      await click(document.querySelector('section [aria-label=More]'));
      await click('Delete');
      await click(document.querySelector('button[aria-label="Recently deleted"]'));
      await until('the deleted one', () => titles().join() === 'Plan');
      await click('Empty');
      await click('Cancel');
      equal(titles(), ['Plan']);
      await click('Empty');
      await click('Delete forever');
      await until('nothing', () => !titles().length);
      await click(document.querySelector('button[aria-label="Recently deleted"]'));
      await until('the rest', () => titles().length === 7);
    });
    await check('settings change language and theme', async () => {
      await menu('settings');
      await click('Español');
      await click('Claro');
      equal([document.documentElement.lang, document.documentElement.dataset.theme], ['es', 'light']);
      await click('Acerca de');
      await until('the version', () => document.querySelector('.about')?.innerText.includes('Versión'));
      await click('Cerrar');
    });
    await check('a link that is not a page does not open', async () => {
      const code = await invoke('open_link', { address: 'file:///etc/hosts' }).catch((error) => error.code);
      equal(code, 'link');
    });
    await report('part 1 ended');
    await click(row('Canción'));
    await until('the note', () => text().includes('Canción'));
    // Quitting right after a key.
    await type('Última frase ');
    await menu('quit');
  } else if (PART === 2) {
    await check('everything is there after quitting, even the last words', async () => {
      const notes = await stored();
      equal([document.documentElement.lang, notes.length], ['es', 7]);
      const found = await invoke('view', { place: { kind: 'all' }, search: 'ultima frase' });
      equal(found.notes.length, 1);
    });
    await invoke('save_settings', { settings: { ...(await invoke('settings')), language: 'en', theme: 'dark', sort: 'edited' } });
    await report('part 2 ended', true);
  } else {
    await check('the cheat sheet shows tables, lists that fold and code in color', async () => {
      await click(row('Cheat sheet'));
      await until('the first table', () => document.querySelector('.cm-grid table')?.rows.length > 8);
      const scroller = document.querySelector('.cm-scroller');
      const seen = new Set();
      for (let at = 0; at < scroller.scrollHeight; at += 300) {
        scroller.scrollTop = at;
        await pause(60);
        // The colors of a language arrive after its code.
        if (document.querySelector('.cm-code-head')) await until('the colors', () => document.querySelector('.tok-keyword'));
        for (const one of ['.cm-arrow', '.cm-box', '.tok-keyword', '.cm-code-head', '.cm-inline', '.cm-link', '.cm-tag']) if (document.querySelector(one)) seen.add(one);
      }
      equal(seen.size, 7);
      scroller.scrollTop = 0;
    });
    await check('signs become blocks while typing', async () => {
      await menu('new-note');
      await until('an empty note', () => row('New note'));
      await keys('# Blocks\n[] task\n\n* point\n\n> Fold\ninside\n\n\n" quote\n\n\n```js\nlet a = 1;');
      const wanted = '# Blocks\n- [ ] task\n- point\n> [!toggle]+ Fold\n> inside\n\n\n> quote\n\n\n```js\nlet a = 1;\n```\n';
      let text;
      await until('the text on disk', async () => (text = await saved('Blocks'))?.includes('let a = 1;'));
      equal(text.replace(/\n+/g, '\n'), wanted.replace(/\n+/g, '\n'));
    });
    await check('a list folds, and stays folded', async () => {
      const arrow = await until('the arrow', () => document.querySelector('.cm-arrow'));
      const { left, top } = arrow.getBoundingClientRect();
      const event = (type) => arrow.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: left + 5, clientY: top + 5 }));
      ['mousedown', 'mouseup', 'click'].forEach(event);
      await until('it closed', () => !text().includes('inside'));
      await until('it on disk', async () => (await saved('Blocks')).includes('[!toggle]-'));
    });
    await check('the menu of blocks makes a table, and its cells can be written', async () => {
      await click('Insert');
      await click('Table');
      await until('the table', () => document.activeElement?.classList.contains('cm-cell'));
      document.execCommand('insertText', false, 'Fruit');
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      await pause(80);
      document.execCommand('insertText', false, 'Pieces');
      document.querySelector('.cm-content').focus();
      await until('the table on disk', async () => (await saved('Blocks')).includes('| Fruit | Pieces |'));
    });
    await check('an image comes in, and shows', async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 30 });
      canvas.getContext('2d').fillRect(0, 0, 40, 30);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const data = new DataTransfer();
      data.items.add(new File([blob], 'square.png', { type: 'image/png' }));
      const line = document.querySelector('.cm-line');
      const { left, top } = line.getBoundingClientRect();
      line.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data, clientX: left + 2, clientY: top + 5 }));
      await until('the image', () => document.querySelector('.cm-image')?.naturalWidth > 0);
      await until('it on disk', async () => (await saved('Blocks')).includes('](image:'));
    });
    await check('a link opens another note, or makes it', async () => {
      await click(row('Pizza dough'));
      await until('the note', () => text().includes('flour'));
      await keys('[[Sauce]] #dinner ');
      await until('the link', () => document.querySelector('.cm-link'));
      await until('it on disk', async () => (await stored()).some((one) => one.title.includes('Sauce')));
      const link = document.querySelector('.cm-link');
      const { left, top, width, height } = link.getBoundingClientRect();
      link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, metaKey: true, clientX: left + width / 2, clientY: top + height / 2 }));
      await until('the new note', () => row('Sauce'));
      await until('who links here', () => all('.status button').some((one) => one.textContent.includes('1 note')));
      await click('All notes');
      await click('dinner');
      await until('the notes of the tag', () => titles().length === 1);
      await click('dinner');
      await click('All notes');
    });
    await check('the history shows what was there, and brings it back', async () => {
      const long = `# Garden ideas\n\nLavender by the window. ${'It needs sun and little water. '.repeat(5)}`;
      const { id } = (await stored()).find((one) => one.title === 'Garden ideas');
      await invoke('save_note', { id, text: long, steps: null });
      await invoke('save_note', { id, text: '# Garden ideas\n\nOnly roses', steps: null });
      await click(row('Garden ideas'));
      await until('the change', () => text().includes('roses'));
      await click('History');
      // The way of comparing is remembered, also from another run.
      const split = await until('the button', () => named('Side by side'));
      if (split.getAttribute('aria-pressed') === 'true') await click('Side by side');
      await until('the version', () => document.querySelector('.cm-gone, .cm-back') && document.querySelector('.read'));
      if (document.querySelector('.cm-editor').offsetHeight < 200) throw new Error('the version does not show');
      const places = await until('what changed', () => document.querySelector('aside .goes') && all('aside li button'));
      equal(places[0].getAttribute('aria-current'), 'false');
      await click(places[0]);
      await until('now', () => document.querySelector('.head strong').textContent === 'Now' && places[0].getAttribute('aria-current') === 'true');
      await click(places[1]);
      await until('the version again', () => document.querySelector('.cm-gone, .cm-back'));
      await click('Side by side');
      await until('two columns', () => all('.cm-mergeView .cm-editor').length === 2 && document.querySelector('.cm-merge-a .cm-changedText') && document.querySelector('.cm-merge-b .cm-changedText'));
      equal(all('.sides strong')[1].textContent, 'Now');
      await click('Side by side');
      await until('one column', () => all('.read .cm-editor').length === 1);
      await click('Changes');
      if (document.querySelector('#changes-title')) throw new Error('the list did not close');
      await click('Changes');
      await click('Restore');
      await until('the text from before', () => !document.querySelector('.read') && text().includes('Lavender'));
      await menu('undo');
      await until('the change again', () => text().includes('roses'));
      await menu('redo');
      await until('the version again', () => text().includes('Lavender'));
      await until('it on disk', async () => (await saved('Garden ideas')).includes('Lavender'));
    });
    await check('a note locks, closes and opens with its password', async () => {
      await click(document.querySelector('section [aria-label=More]'));
      await click('Lock');
      await until('the password', () => document.querySelector('#vault-password'));
      fill('#vault-password', 'fictional-1');
      fill('#vault-again', 'fictional-2');
      await pause(50);
      await click('Continue');
      await until('the mistake', () => document.querySelector('[role=alert]')?.textContent.includes('same'));
      fill('#vault-again', 'fictional-1');
      await pause(50);
      await click('Continue');
      await until('the recovery key', () => document.querySelector('.key')?.textContent.length > 20);
      window.recovery = document.querySelector('.key').textContent;
      await click('I have kept it');
      await until('the note locked', async () => (await stored()).find((one) => one.title === 'Garden ideas').locked);
      await click('Close locked notes');
      await until('the form', () => document.querySelector('#pane-secret'));
      if (document.body.innerText.includes('Lavender')) throw new Error('the text still shows');
      const found = await invoke('view', { place: { kind: 'all' }, search: 'lavender' });
      equal(found.notes.length, 0);
      equal(await invoke('versions', { note: (await stored()).find((one) => one.locked).id }).catch((error) => error.code), 'locked');
      fill('#pane-secret', 'wrong');
      await pause(50);
      await click('Open');
      await until('the mistake', () => document.querySelector('[role=alert]')?.textContent.includes('not the password'));
      fill('#pane-secret', 'fictional-1');
      await pause(50);
      await click('Open');
      await until('the text', () => text().includes('Lavender'));
    });
    await check('the recovery key opens the notes and changes the password', async () => {
      await click('Close locked notes');
      await click('I forgot the password');
      fill('#vault-secret', window.recovery);
      fill('#vault-password', 'fictional-3');
      fill('#vault-again', 'fictional-3');
      await pause(50);
      await click('Change');
      await until('the text', () => !document.querySelector('dialog[open]') && text().includes('Lavender'));
    });
    await check('everything goes to a file', async () => {
      await menu('export');
      await until('the window', () => document.querySelector('#export-where'));
      const where = document.querySelector('#export-where');
      where.value = 'all';
      where.dispatchEvent(new Event('change', { bubbles: true }));
      await pause(50);
      await click(document.querySelector('dialog [role=switch][aria-label="Locked notes"]'));
      await click('Export');
      await until('the notice', () => document.body.innerText.includes('notes exported'));
    });
    await check('and comes back, with or without what is here', async () => {
      const before = (await stored()).length;
      await menu('import');
      await click('Import');
      await until('nothing new', () => document.body.innerText.includes('Everything in that file'));
      equal((await stored()).length, before);
      const { id } = (await stored()).find((one) => one.title === 'Books to read');
      await invoke('save_note', { id, text: '# Books to read\n\nChanged here', steps: null });
      for (const [conflict, more] of [['skip', 0], ['both', 1]]) {
        await menu('import');
        const select = await until('the choice', () => document.querySelector('#conflict'));
        select.value = conflict;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await pause(50);
        await click('Import');
        await until('it ended', () => !document.querySelector('dialog[open]'));
        equal((await stored()).length, before + more);
      }
      if (!(await saved('Books to read')).match(/Changed here|library/)) throw new Error('the text is not there');
    });
    await check('Markdown goes to its own folder', async () => {
      const count = await invoke('export_markdown', { what: { scope: { kind: 'all' }, history: false, images: true, locked: false }, name: 'Notes' });
      equal(count, (await stored()).filter((one) => !one.locked).length);
    });
    await check('the quick note keeps what is written when it closes', async () => {
      await invoke('quick');
      const inside = (script) => invoke('in_quick', { script });
      await until('its window', () => inside('1').then(() => true, () => false));
      await pause(1200);
      await inside(`document.querySelector('.cm-content').focus(); document.execCommand('insertText', false, 'From the quick note')`);
      await pause(100);
      await inside(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))`);
      await until('the note in the list', () => row('From the quick note'));
    });
    await check('a note open in both windows says the same in both', async () => {
      const inside = (script) => invoke('in_quick', { script });
      const write = (words) => inside(`document.querySelector('.cm-content').focus(); document.execCommand('insertText', false, '${words}')`);
      await invoke('quick');
      await pause(400);
      await write('Shared');
      await click(await until('the note in the list', () => row('Shared')));
      await until('its text', () => text().includes('Shared'));
      await write(' from the panel');
      await until('the new text here', () => text().includes('from the panel'));
      getSelection().selectAllChildren(document.querySelector('.cm-content'));
      getSelection().collapseToEnd();
      await type(' and the window');
      await until('both on disk', async () => /panel.*window|window.*panel/s.test((await saved(titles()[1])) ?? '') || (await stored()).some((one) => /panel.*window|window.*panel/.test(one.title)));
      await pause(300);
      await inside(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))`);
      await pause(400);
      if (!(await stored()).some((one) => one.title.includes('panel') && one.title.includes('window'))) throw new Error('one replaced the other');
    });
    await check('replacing the open note with the one of a file shows it', async () => {
      await click(row('Books to read') ?? (await until('the note', () => row('Books to read'))));
      const { id } = (await stored()).find((one) => one.title === 'Books to read');
      await invoke('note', { id });
      await menu('import');
      const select = await until('the choice', () => document.querySelector('#conflict'));
      select.value = 'replace';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await pause(50);
      await click('Import');
      await until('it ended', () => !document.querySelector('dialog[open]'));
      await until('the text of the file', () => text().includes('library'));
    });
    await check('nothing takes the place of the window', async () => {
      location.href = 'http://127.0.0.1:9/';
      await pause(400);
      if (!row('Books to read')) throw new Error('the window went away');
    });
    await check('quitting waits when something could not be saved', async () => {
      await invoke('break_saving', { on: true });
      await click(row('Packing list'));
      await until('the note', () => text().includes('Jacket'));
      await type('Kept in memory');
      await until('the notice', () => document.body.innerText.includes('could not be saved'));
      await click(row('Garden ideas'));
      await until('the other note', () => text().includes('Lavender'));
      await click(row('Packing list'));
      await until('what was written', () => text().includes('Kept in memory'));
      await invoke('ask_to_quit');
      await pause(3600);
      if (!text().includes('Kept in memory')) throw new Error('gone');
      await invoke('break_saving', { on: false });
      await click('Try again');
      await until('it on disk', async () => {
        for (const { id } of await stored()) if ((await invoke('note', { id })).text.includes('Kept in memory')) return true;
      });
    });
    await check('the time of the history and the other settings are kept', async () => {
      await menu('settings');
      await click('History');
      const select = await until('the time', () => document.querySelector('#keep'));
      select.value = 'month';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await until('it saved', async () => (await invoke('settings')).keep === 'month');
      for (const section of ['Locked notes', 'Quick note', 'Export and import', 'Updates', 'About', 'General']) await click(section);
      await click('Close');
    });
    await report('part 3 ended', true);
  }
})();
